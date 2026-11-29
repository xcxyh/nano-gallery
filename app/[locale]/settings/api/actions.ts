'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/utils/supabase/server';
import { getPersonalImageKey, listPersonalImageProviders, removePersonalImageKey, savePersonalImageKey } from '@/utils/personal-image-keys';
import { findImageModel, IMAGE_MODELS, isImageProvider } from '@/utils/image-options';
import { ImageApiError } from '@/utils/image-api-errors';
import { validImageKey } from '@/utils/image-settings';
import { testGeminiModel } from '@/utils/gemini-images';
import { testOpenAIModel } from '@/utils/openai-images';

export async function getMyImageProviders() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  return { providers: user ? await listPersonalImageProviders(user.id) : [] };
}

export async function managePersonalImageKey(provider: unknown, operation: unknown, form: FormData) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return 'signIn';
  if (!isImageProvider(provider)) return 'error';

  try {
    switch (operation) {
      case 'remove':
        await removePersonalImageKey(user.id, provider);
        revalidatePath('/[locale]/settings/api', 'page');
        return 'removed';
      case 'save': {
        const key = String(form.get('apiKey') ?? '').trim();
        if (!key) return 'noKey';
        if (!validImageKey(key)) return 'invalidKey';
        await savePersonalImageKey(user.id, provider, key);
        revalidatePath('/[locale]/settings/api', 'page');
        return 'saved';
      }
      case 'test': {
        const typedKey = String(form.get('apiKey') ?? '').trim();
        const key = typedKey || await getPersonalImageKey(user.id, provider);
        if (!key) return 'noKey';
        if (!validImageKey(key)) return 'invalidKey';
        const model = form.get('model') ?? IMAGE_MODELS[provider][0].id;
        if (typeof model !== 'string' || !findImageModel(provider, model)) return 'invalidModel';
        if (provider === 'openai') {
          await testOpenAIModel(key, model);
        } else {
          await testGeminiModel({ model, apiKey: key });
        }
        return 'connectionOk';
      }
      default:
        return 'error';
    }
  } catch (error) {
    return error instanceof ImageApiError ? error.code : 'error';
  }
}
