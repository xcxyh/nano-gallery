'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { PUBLIC_GALLERY_TAG } from '@/utils/gallery-templates';
import { isGalleryAdmin } from '@/utils/admin';
import { getImageSettings, saveImageSettings, validImageKey, validImageModel } from '@/utils/image-settings';
import { testGeminiModel } from '@/utils/gemini-images';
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

export async function updateImageConnection(form: FormData, testOnly: boolean) {
  if (!await isGalleryAdmin()) return 'forbidden';
  const model = String(form.get('model') ?? '').trim();
  const inputKey = String(form.get('apiKey') ?? '').trim();
  const enabled = form.get('enabled') === 'on';
  if (!validImageModel(model)) return 'invalidModel';
  if (inputKey && !validImageKey(inputKey)) return 'invalidKey';

  try {
    const existing = await getImageSettings();
    const settings = { enabled, model, apiKey: inputKey || existing.apiKey };
    if (testOnly || (enabled && (settings.apiKey !== existing.apiKey || model !== existing.model || !existing.enabled))) {
      await testGeminiModel(settings);
    } else if (enabled && !settings.apiKey) {
      return 'noKey';
    }
    if (testOnly) return 'connectionOk';

    await saveImageSettings(settings);
    revalidatePath('/[locale]/admin', 'page');
    return 'settingsSaved';
  } catch (error) {
    return error instanceof ImageApiError ? error.code : 'error';
  }
}
