'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { PUBLIC_GALLERY_TAG } from '@/utils/gallery-templates';
import { isGalleryAdmin } from '@/utils/admin';
import { getImageSettings, getSiteImageKey, saveImageSettings, validImageKey } from '@/utils/image-settings';
import { testGeminiModel } from '@/utils/gemini-images';
import { testOpenAIModel } from '@/utils/openai-images';
import { findImageModel, IMAGE_MODELS, isImageProvider } from '@/utils/image-options';
import { ImageApiError } from '@/utils/image-api-errors';
import { supabaseAdmin } from '@/utils/supabase/admin';

export async function moderateTemplate(templateId: string, operation: string, status: string, published: boolean) {
  if (!await isGalleryAdmin()) return 'forbidden';
  if (!/^[1-9]\d{0,18}$/.test(templateId) || typeof published !== 'boolean') return 'error';

  const updates = {
    approve: { status: 'approved' },
    reject: { status: 'rejected', is_published: false },
    publish: { is_published: true },
    unpublish: { is_published: false },
    restore: { status: 'approved', is_published: false },
  };
  const allowed = status === 'pending' ? ['approve', 'reject'] :
    status === 'approved' ? [published ? 'unpublish' : 'publish'] :
    status === 'rejected' ? ['restore'] : [];
  if (!allowed.includes(operation)) return 'error';

  const { data, error } = await supabaseAdmin.from('templates')
    .update(updates[operation as keyof typeof updates])
    .eq('id', templateId)
    .eq('status', status)
    .eq('is_published', published)
    .select('id')
    .maybeSingle();

  if (error) return 'error';
  if (!data) return 'changed';
  revalidateTag(PUBLIC_GALLERY_TAG);
  revalidatePath('/[locale]/admin', 'page');
  revalidatePath('/[locale]', 'page');
  return 'ok';
}

export async function updateImageConnection(provider: unknown, form: FormData, testOnly: boolean) {
  if (!await isGalleryAdmin()) return 'forbidden';
  if (!isImageProvider(provider)) return 'error';
  const model = String(form.get('model') ?? '').trim();
  const inputKey = String(form.get('apiKey') ?? '').trim();
  const useDefault = form.get('useAdministratorKey') === 'on';
  const enabled = form.get('enabled') === 'on';
  if (!findImageModel(provider, model)) return 'invalidModel';
  if (inputKey && !validImageKey(inputKey)) return 'invalidKey';
  if (useDefault && inputKey) return 'keySourceConflict';
  const choices = form.getAll('models');
  const models = IMAGE_MODELS[provider].map(option => option.id).filter(id => choices.includes(id));
  if (!testOnly && !models.includes(model)) return 'invalidModel';

  try {
    const existing = await getImageSettings(provider).catch(error => {
      if (!inputKey && !useDefault) throw error;
      return null;
    });
    const override = useDefault ? '' : inputKey || existing?.apiKey || '';
    const apiKey = (enabled || testOnly) ? await getSiteImageKey(provider, override) : '';
    if ((enabled || testOnly) && !apiKey) return 'noKey';
    const test = (id: string) => provider === 'openai' ? testOpenAIModel(apiKey, id) : testGeminiModel({ model: id, apiKey });
    if (testOnly) {
      await test(model);
      return 'connectionOk';
    }
    if (enabled) await Promise.all(models.map(test));

    await saveImageSettings(provider, { enabled, model, models, apiKey: override });
    revalidatePath('/[locale]/admin', 'page');
    revalidatePath('/[locale]', 'page');
    return 'settingsSaved';
  } catch (error) {
    return error instanceof ImageApiError ? error.code : 'error';
  }
}
