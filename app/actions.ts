'use server';

import { randomUUID } from "node:crypto";
import { createClient } from "@/utils/supabase/server";
import { supabaseAdmin } from "@/utils/supabase/admin";
import { GenerationConfig, User, Template, TemplateSummary } from "@/types";
import { revalidatePath, revalidateTag } from 'next/cache';
import { TEMPLATE_SUMMARY_FIELDS, toTemplateSummary, listPublicTemplates, PUBLIC_GALLERY_TAG } from '@/utils/gallery-templates';
import { validateEmail, normalizeEmail, extractUsernameFromEmail } from "@/utils/username";
import { ensureUserProfile, findAuthUserByEmail, getProvidersForUser, toAppUser } from "@/utils/auth";

import { getImageSettings, getSiteImageKey } from '@/utils/image-settings';
import { generateGeminiImage } from '@/utils/gemini-images';
import { generateOpenAIImage, prepareOpenAIImageRequest } from '@/utils/openai-images';
import { ImageApiError, type ImageApiFailure } from '@/utils/image-api-errors';
import { findImageModel, IMAGE_MODELS, IMAGE_SIZES, isImageAspectRatio, isImageProvider, isImageSelection, type ImageSelection, type ImageSource } from '@/utils/image-options';
import { DEFAULT_USER_CREDITS } from '@/utils/image-credits';
import { prepareRemix, REMIX_WORKS_BUCKET } from '@/utils/remix-generation';
import { viewerCanEditTemplates } from '@/utils/template-membership';
import { templateReferencePaths } from '@/utils/template-reference-paths';
import { getPersonalImageKey } from '@/utils/personal-image-keys';
import { parseReferenceImage, resolveTemplateReferences } from '@/utils/template-references';

const ADMIN_CODE = process.env.ADMIN_ACCESS_CODE?.trim() || null;

// --- Auth Actions ---

export async function loginAction(email: string, password: string) {
  try {
    // 验证邮箱格式
    const emailValidation = validateEmail(email);
    if (!emailValidation.valid) {
      return { success: false, error: emailValidation.error || "Invalid email format." };
    }

    const supabase = await createClient();
    // 规范化邮箱（转小写，去空格）
    const normalizedEmail = normalizeEmail(email);

    // 1. Explicit Sign In
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (error) {
      console.error("Login Error Details:", error);

      // 提供更详细的错误信息
      if (error.message.includes('Invalid login credentials') || error.message.includes('invalid_credentials')) {
        try {
          const existingUser = await findAuthUserByEmail(normalizedEmail);
          const providers = existingUser ? getProvidersForUser(existingUser) : new Set<string>();

          if (providers.has('google') && !providers.has('email')) {
            return { success: false, error: "该邮箱已绑定 Google 登录，请使用 Google 继续登录。" };
          }
        } catch (lookupError) {
          console.error("Failed to inspect auth providers during login:", lookupError);
        }

        return { success: false, error: "邮箱或密码错误，请检查后重试" };
      }
      if (error.message.includes('Email not confirmed') || error.message.includes('email_not_confirmed')) {
        return { success: false, error: "请先确认您的邮箱地址。请检查您的邮箱收件箱（包括垃圾邮件文件夹）" };
      }
      if (error.message.includes('User not found')) {
        return { success: false, error: "该邮箱未注册，请先注册" };
      }

      return { success: false, error: error.message || "登录失败，请稍后重试" };
    }

    if (!data.user) {
      return { success: false, error: "登录失败，未获取到用户信息" };
    }

    const profile = await ensureUserProfile(data.user, {
      fallbackName: extractUsernameFromEmail(normalizedEmail)
    });

    revalidatePath('/');
    return {
      success: true,
      user: toAppUser(data.user, profile) as User
    };
  } catch (err: any) {
    console.error("Login Error:", err);
    return { success: false, error: "Authentication service unavailable." };
  }
}

export async function registerAction(email: string, password: string, accessCode?: string) {
  try {
    // 验证邮箱格式
    const emailValidation = validateEmail(email);
    if (!emailValidation.valid) {
      return { success: false, error: emailValidation.error || "Invalid email format." };
    }

    // 验证密码
    if (!password || password.length < 6) {
      return { success: false, error: "密码至少需要 6 个字符" };
    }

    const supabase = await createClient();
    // 规范化邮箱（转小写，去空格）
    const normalizedEmail = normalizeEmail(email);
    // 从邮箱中提取用户名作为显示名称
    const displayName = extractUsernameFromEmail(normalizedEmail);

    let existingAuthUser = null;
    try {
      existingAuthUser = await findAuthUserByEmail(normalizedEmail);
    } catch (lookupError) {
      console.error("Failed to inspect existing auth users during signup:", lookupError);
      return { success: false, error: "注册服务暂时不可用，请稍后重试" };
    }

    if (existingAuthUser) {
      const providers = getProvidersForUser(existingAuthUser);

      if (providers.has('google') && !providers.has('email')) {
        return { success: false, error: "该邮箱已使用 Google 注册，请使用 Google 继续登录。如需密码登录，请先在已登录状态下绑定密码。" };
      }

      return { success: false, error: "该邮箱已被注册，请使用其他邮箱或直接登录" };
    }

    const trimmedAccessCode = accessCode?.trim() || '';
    if (trimmedAccessCode) {
      if (!ADMIN_CODE) {
        return { success: false, error: "管理员邀请码未配置，当前无法创建管理员账户" };
      }

      if (trimmedAccessCode !== ADMIN_CODE) {
        return { success: false, error: "邀请码无效，请检查后重试" };
      }
    }

    // 1. Sign Up
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: { name: displayName }, // Metadata
        emailRedirectTo: undefined, // 如果不需要重定向，可以设置为 undefined
      },
    });

    if (error) {
      console.error("Signup Error:", error);
      // 处理邮箱已存在的错误
      if (error.message.includes('already registered') || error.message.includes('already exists') || error.message.includes('User already registered')) {
        return { success: false, error: "该邮箱已被注册，请使用其他邮箱或直接登录" };
      }
      return { success: false, error: error.message || "注册失败，请稍后重试" };
    }

    if (!data.user) {
      return { success: false, error: "注册失败，未创建用户" };
    }

    // 2. 如果 Supabase 启用了邮箱确认，使用 admin client 自动确认邮箱
    // 这样用户注册后可以立即登录，无需等待邮箱确认
    if (!data.user.email_confirmed_at) {
      try {
        // 使用 admin client 更新用户邮箱确认状态
        // 注意：这需要 Supabase 项目启用了 admin API 和正确的 SERVICE_ROLE_KEY
        const { data: updatedUser, error: confirmError } = await supabaseAdmin.auth.admin.updateUserById(
          data.user.id,
          {
            email_confirm: true,
            // 也可以设置 confirmed_at 时间戳
            user_metadata: data.user.user_metadata || {}
          }
        );
        if (confirmError) {
          console.warn("Failed to auto-confirm email:", confirmError);
          console.warn("提示：如果登录失败，请在 Supabase Dashboard 中禁用邮箱确认功能");
          // 即使确认失败，也继续创建 profile
        } else {
          console.log("✅ Email auto-confirmed for user:", updatedUser?.user?.email);
        }
      } catch (confirmErr: any) {
        console.warn("Error auto-confirming email:", confirmErr);
        console.warn("提示：请在 Supabase Dashboard > Authentication > Settings 中禁用邮箱确认");
        // 如果 admin API 不可用，用户需要手动确认邮箱或在 Dashboard 中禁用邮箱确认
      }
    }

    // 3. Determine Role and Credits based on Access Code
    const isSuperUser = trimmedAccessCode !== '' && trimmedAccessCode === ADMIN_CODE;
    const role = isSuperUser ? 'admin' : 'user';
    const credits = isSuperUser ? 9999 : DEFAULT_USER_CREDITS;

    let profile;
    try {
      profile = await ensureUserProfile(data.user, {
        fallbackName: displayName,
        role,
        credits
      });
    } catch (profileError: any) {
      console.error("Profile creation error:", profileError);
      const details = profileError?.message || JSON.stringify(profileError, null, 2);

      let errorMessage = "注册成功，但创建用户资料失败。";
      if (details?.includes('permission denied') || profileError?.code === '42501') {
        errorMessage += " 这可能是 RLS 策略问题，请检查 Supabase 配置。";
      } else if (details) {
        errorMessage += ` 错误详情: ${details}`;
      }
      errorMessage += " 请稍后重试登录（登录时会自动创建 profile）。";

      return {
        success: false,
        error: errorMessage
      };
    }

    revalidatePath('/');
    return {
      success: true,
      user: toAppUser(data.user, profile) as User
    };
  } catch (err: any) {
    console.error("Register Exception:", err);
    return { success: false, error: "Registration service unavailable." };
  }
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath('/');
  return { success: true };
}

export async function getSessionAction() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return null;

    const profile = await ensureUserProfile(user);
    return toAppUser(user, profile) as User;
  } catch (e) {
    console.error("getSessionAction error:", e);
    return null;
  }
}

// --- Generation Action ---

export async function generateImageAction(config: GenerationConfig) {
  return generateImage(config);
}

export async function generateRemixAction(id: string, input: FormData, selection: ImageSource | ImageSelection, output?: Pick<GenerationConfig, 'aspectRatio' | 'imageSize'>): Promise<ImageGenerationResult> {
  if (!(input instanceof FormData)) return { success: false, errorCode: 'remixUnavailable' };
  const routing = typeof selection === 'string' ? { source: selection } : { imageSelection: selection };
  return generateImage({
    prompt: '', ...routing,
    aspectRatio: output === undefined ? '1:1' : output?.aspectRatio,
    imageSize: output === undefined ? '1K' : output?.imageSize,
  }, { id, input, useTemplateRatio: output === undefined });
}

type ImageGenerationResult = {
  success: boolean;
  images?: { url: string }[];
  error?: string;
  errorCode?: ImageApiFailure;
  remainingCredits?: number;
};

async function generateImage(config: GenerationConfig, remix?: { id: string; input: FormData; useTemplateRatio: boolean }): Promise<ImageGenerationResult> {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return { success: false, error: 'Unauthorized' };

  const { data: profile } = await supabaseAdmin.from('profiles')
    .select('credits,role').eq('id', user.id).single();
  if (!profile) return { success: false, error: 'Profile not found' };

  const imageCount = config?.imageCount ?? 1;
  const prompt = typeof config?.prompt === 'string' ? config.prompt.trim() : '';
  const selection = config?.imageSelection;
  const legacySource = config?.source ?? 'site';
  if (selection !== undefined && !isImageSelection(selection)) return { success: false, errorCode: 'modelUnavailable' };
  if ((!prompt && !remix) || !isImageAspectRatio(config?.aspectRatio) ||
    (legacySource !== 'site' && !isImageProvider(legacySource)) ||
    !Number.isInteger(imageCount) || imageCount < 1 || imageCount > 3) {
    return { success: false, errorCode: 'generationFailed' };
  }

  const source = selection?.source ?? (legacySource === 'site' ? 'site' : 'personal');
  const provider = selection?.provider ?? (legacySource === 'site' ? 'google' : legacySource);
  const isAdmin = profile.role === 'admin';
  const chargeCredits = source === 'site' && !isAdmin;

  let reservation: string | null = null;
  let generationRequest: string | null = null;
  try {
    const site = source === 'site' ? await getImageSettings(provider).catch(() => { throw new ImageApiError('providerUnavailable'); }) : null;
    if (site && !site.enabled) throw new ImageApiError('disabled');
    const model = findImageModel(provider, selection?.model ?? site?.model ?? IMAGE_MODELS[provider][0].id);
    if (!model || (site && !site.models.includes(model.id))) throw new ImageApiError('modelUnavailable');
    const costPerImage = IMAGE_SIZES.includes(config.imageSize) ? model.credits[config.imageSize] : undefined;
    if (!costPerImage) throw new ImageApiError('unsupportedImageSize');
    if (chargeCredits && profile.credits < costPerImage * imageCount) throw new ImageApiError('insufficientCredits');
    const apiKey = site
      ? await getSiteImageKey(provider, site.apiKey).catch(() => { throw new ImageApiError('providerUnavailable'); })
      : await getPersonalImageKey(user.id, provider);
    if (!apiKey) throw new ImageApiError(source === 'site' ? 'noKey' : 'personalKeyMissing');

    if (!isAdmin) {
      generationRequest = randomUUID();
      const { data: decision, error } = await supabaseAdmin.rpc('claim_image_generation', {
        request_id: generationRequest, user_id: user.id, amount: imageCount,
      });
      if (error) throw new ImageApiError('generationFailed');
      if (decision !== 'allowed') {
        generationRequest = null;
        if (decision === 'generationInProgress' || decision === 'generationCooldown' || decision === 'dailyGenerationLimit') {
          throw new ImageApiError(decision);
        }
        throw new ImageApiError('generationFailed');
      }
    }

    const prepared = remix
      ? await prepareRemix(client, remix.id, remix.input, isAdmin)
      : null;
    const setup = prepared && remix?.useTemplateRatio ? { ...config, aspectRatio: prepared.aspectRatio } : config;
    const reframe = prepared && setup.aspectRatio !== prepared.aspectRatio
      ? '\nReframe the final composition for a ' + setup.aspectRatio + ' output. Keep the main subject and key scene elements of the requested result.' : '';
    const text = (prepared?.prompt ?? prompt) + reframe;
    const selected = config.referenceImages?.length ? config.referenceImages : (config.referenceImage ? [config.referenceImage] : []);
    const originals = prepared?.referenceImages ?? await resolveTemplateReferences(client, selected).catch(() => {
      throw new ImageApiError('invalidReferences');
    });
    const references = originals.map(image => parseReferenceImage(image)!);
    const openAIRequest = provider === 'openai' ? await prepareOpenAIImageRequest(model.id, user.id, text, setup, references) : null;
    const parts = [{ text }, ...references.map(inlineData => ({ inlineData }))];

    if (chargeCredits) {
      reservation = randomUUID();
      const { data: held, error } = await supabaseAdmin.rpc('reserve_image_credits', {
        reservation_id: reservation, user_id: user.id, amount: costPerImage * imageCount,
      });
      if (error) throw new ImageApiError('generationFailed');
      if (!held) {
        reservation = null;
        throw new ImageApiError('insufficientCredits');
      }
    }

    const storage = supabaseAdmin.storage.from(prepared ? REMIX_WORKS_BUCKET : 'images');
    const attempts = await Promise.allSettled(Array.from({ length: imageCount }, async () => {
      const image = openAIRequest
        ? await generateOpenAIImage(apiKey, openAIRequest)
        : await generateGeminiImage({ model: model.id, apiKey }, setup, parts);
      const extension = image.mimeType === 'image/jpeg' ? 'jpg' : image.mimeType.split('/')[1];
      const id = randomUUID();
      const file = user.id + '/' + id + '.' + extension;
      const { error } = await storage.upload(file, Buffer.from(image.data, 'base64'), { contentType: image.mimeType });
      if (error) throw new ImageApiError('generationFailed');
      const url = prepared ? '/api/remix-works/' + id : storage.getPublicUrl(file).data.publicUrl;
      return { id, file, url };
    }));

    const delivered = attempts.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    if (delivered.length === 0) {
      const firstError = attempts.find(result => result.status === 'rejected');
      throw firstError?.reason ?? new ImageApiError('generationFailed');
    }

    if (prepared && remix) {
      const work = delivered[0];
      const completion = {
        work_id: work.id, user_id: user.id, source_id: remix.id, work_title: prepared.title,
        work_prompt: prepared.workPrompt, ratio: setup.aspectRatio, path: work.file,
        credit_reservation: reservation, cost: chargeCredits ? costPerImage : 0,
      };
      let { data, error } = await supabaseAdmin.rpc('complete_remix_work', completion);
      if (error) ({ data, error } = await supabaseAdmin.rpc('complete_remix_work', completion));
      if (error) {
        const { data: committed, error: readError } = await client.from('remix_works').select('id').eq('id', work.id).maybeSingle();
        if (committed) {
          reservation = null;
          const { data: current } = chargeCredits
            ? await supabaseAdmin.from('profiles').select('credits').eq('id', user.id).maybeSingle() : { data: null };
          return { success: true, images: [{ url: work.url }], remainingCredits: current?.credits };
        }
        if (!readError) await storage.remove([work.file]);
        throw new ImageApiError('generationFailed');
      }
      if (!data?.success) {
        await storage.remove([work.file]);
        throw new ImageApiError('generationFailed');
      }
      reservation = null;
      return { success: true, images: [{ url: work.url }], remainingCredits: data.remainingCredits ?? undefined };
    }

    let remainingCredits: number | undefined;
    if (reservation) {
      const settlement = { reservation_id: reservation, user_id: user.id, amount: costPerImage * delivered.length };
      let { data, error } = await supabaseAdmin.rpc('settle_image_credits', settlement);
      if (error) ({ data, error } = await supabaseAdmin.rpc('settle_image_credits', settlement));
      if (error) throw new ImageApiError('generationFailed');
      if (!data?.success) {
        const { error: cleanupError } = await storage.remove(delivered.map(image => image.file));
        if (cleanupError) console.error('Image generation could not clean up undelivered uploads');
        throw new ImageApiError('generationFailed');
      }
      reservation = null;
      remainingCredits = data.remainingCredits;
    }

    return { success: true, images: delivered.map(({ url }) => ({ url })), remainingCredits };
  } catch (error) {
    const errorCode = error instanceof ImageApiError ? error.code : 'generationFailed';
    console.error('Image generation failed:', errorCode);
    return { success: false, errorCode };
  } finally {
    if (reservation) {
      try {
        const { error } = await supabaseAdmin.rpc('settle_image_credits', {
          reservation_id: reservation, user_id: user.id, amount: 0,
        });
        if (error) console.error('Image credit reservation release failed');
      } catch {
        console.error('Image credit reservation release failed');
      }
    }
    if (generationRequest) {
      try {
        const { error } = await supabaseAdmin.from('image_generation_requests').update({ finished_at: new Date().toISOString() })
          .eq('id', generationRequest).eq('owner_id', user.id);
        if (error) console.error('Image generation request release failed');
      } catch {
        console.error('Image generation request release failed');
      }
    }
  }
}

// --- Data Actions ---

export async function saveTemplateAction(template: Template) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  // Check user role for auto-approval
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  const isAdmin = profile?.role === 'admin';
  const status = isAdmin ? 'approved' : 'pending';

  let references: string[];
  try {
    const selected = template.referenceImages?.length ? template.referenceImages : (template.referenceImage ? [template.referenceImage] : []);
    references = await resolveTemplateReferences(supabase, selected);
  } catch {
    return { success: false, error: 'Reference images could not be saved' };
  }

  // Convert FE Template model to DB columns
  const templateData = {
    title: template.title,
    prompt: template.prompt,
    aspect_ratio: template.aspectRatio,
    image_url: template.imageUrl,
    reference_image: references[0],
    reference_images: references,
    author: template.author,
    owner_id: user.id,
    is_published: template.isPublished,
    status: status
  };

  const { error } = await supabase.from('templates').insert(templateData);

  if (error) {
    // Check for missing column error and fallback
    if (error.code === '42703' || error.message.includes('column "reference_images" of relation "templates" does not exist')) {
      console.warn("Column reference_images missing, falling back to legacy insert");
      const legacyData = { ...templateData };
      delete (legacyData as any).reference_images;
      
      const { error: retryError } = await supabase.from('templates').insert(legacyData);
      if (retryError) {
        console.error("Save Error (Retry)", retryError);
        return { success: false, error: retryError.message };
      }
    } else {
      console.error("Save Error", error);
      return { success: false, error: error.message };
    }
  }

  if (isAdmin) revalidateTag(PUBLIC_GALLERY_TAG);
  revalidatePath('/[locale]', 'page');
  return { success: true };
}

export async function getTemplatesAction(page: number = 1, limit: number = 20, search: string = '') {
  return listPublicTemplates(page, limit, search);
}

export async function getMyTemplatesAction(page: number = 1, limit: number = 20, search: string = '') {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return [];

  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabase
    .from('templates')
    .select(TEMPLATE_SUMMARY_FIELDS)
    .eq('owner_id', user.id);

  if (search) {
    query = query.ilike('title', '%' + search.trim().slice(0,100) + '%');
  }

  const { data, error } = await query
    .order('created_at', { ascending: false, nullsFirst: false })
    .range(from, to);

  if (error) return [];

  return data.map(toTemplateSummary);
}

export async function getAdvancedTemplateAction(id: string): Promise<Template | null> {
  if (!/^[1-9]\d{0,18}$/.test(id)) return null;
  const client = await createClient();
  if (!await viewerCanEditTemplates(client)) return null;
  const { data: visible } = await client.from('templates').select('id').eq('id', id).maybeSingle();
  if (!visible) return null;
  const { data } = await supabaseAdmin.from('templates').select('id,title,prompt,aspect_ratio,image_url,reference_count')
    .eq('id', id).maybeSingle();
  if (!data) return null;
  return {
    id: String(data.id), title: data.title, prompt: data.prompt ?? '', aspectRatio: data.aspect_ratio,
    imageUrl: data.image_url, referenceImages: templateReferencePaths(id, data.reference_count ?? 0),
  };
}

export async function getTemplateEditingAccessAction() {
  return viewerCanEditTemplates(await createClient());
}
