import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { findImageModel, IMAGE_MODELS, IMAGE_PROVIDERS, isImageProvider, type ImageProvider, type SiteImageOption } from '@/utils/image-options';
import { getPersonalImageKey, listPersonalImageProviders } from '@/utils/personal-image-keys';
import { supabaseAdmin } from '@/utils/supabase/admin';

export type ImageConnection = { model: string; apiKey: string };
export type SiteImageSettings = {
  enabled: boolean;
  model: string;
  models: string[];
  apiKey: string;
};

function settingsPath(provider: ImageProvider) {
  const file = process.env.IMAGE_SETTINGS_FILE;
  if (!file || !isAbsolute(file)) return null;
  // Keep the original Google file readable. Each provider writes to its own file.
  return provider === 'google' ? file : file + '.openai';
}

export function validImageKey(key: string) {
  return /^[A-Za-z0-9_.-]{10,256}$/.test(key) && !/placeholder|^your_/i.test(key);
}

export async function getImageSettings(provider: ImageProvider): Promise<SiteImageSettings> {
  const models = IMAGE_MODELS[provider].map(model => model.id);
  const fallback = { enabled: true, model: models[0], models, apiKey: '' };
  const file = settingsPath(provider);
  if (!file) return fallback;

  try {
    const saved = JSON.parse(await readFile(file, 'utf8')) as Partial<SiteImageSettings>;
    if (typeof saved.enabled !== 'boolean' || typeof saved.model !== 'string' ||
      (saved.apiKey !== '' && (typeof saved.apiKey !== 'string' || !validImageKey(saved.apiKey)))) {
      throw new Error('Invalid image settings file');
    }
    if (saved.models !== undefined && (!Array.isArray(saved.models) || !saved.models.every(model => typeof model === 'string'))) {
      throw new Error('Invalid enabled image models');
    }
    const allowed = saved.models === undefined ? models : models.filter(model => saved.models.includes(model));
    const preferred = allowed.includes(saved.model) ? saved.model : allowed[0] ?? fallback.model;
    return { enabled: saved.enabled, model: preferred, apiKey: saved.apiKey, models: allowed };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw error;
  }
}

async function getSiteImageKeyOwner() {
  const selectedOwner = process.env.SITE_IMAGE_KEY_OWNER_ID?.trim();
  let query = supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
  if (selectedOwner) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(selectedOwner)) return null;
    query = query.eq('id', selectedOwner);
  }
  const { data, error } = await query.limit(2);
  if (error) throw new Error('Could not read site image key owner');
  return data?.length === 1 ? data[0].id : null;
}

export async function listDefaultSiteImageProviders() {
  const owner = await getSiteImageKeyOwner();
  return owner ? listPersonalImageProviders(owner) : [];
}

export async function getSiteImageKey(provider: ImageProvider, override: string) {
  if (override) return override;
  const owner = await getSiteImageKeyOwner();
  return owner ? getPersonalImageKey(owner, provider) : '';
}

export async function listSiteImageOptions(preview = false): Promise<SiteImageOption[]> {
  const configuredDefault = process.env.SITE_IMAGE_DEFAULT_PROVIDER?.trim();
  const providers = isImageProvider(configuredDefault)
    ? [configuredDefault, ...IMAGE_PROVIDERS.filter(provider => provider !== configuredDefault)]
    : IMAGE_PROVIDERS;
  const entries = await Promise.all(providers.map(async provider => ({
    provider, settings: await getImageSettings(provider).catch(() => null),
  })));
  const needsDefault = !preview && entries.some(({ settings }) => settings?.enabled && !settings.apiKey);
  const defaults = needsDefault ? await listDefaultSiteImageProviders().catch(() => null) : [];

  return entries.map(({ provider, settings }) => {
    if (!settings) return { provider, defaultModel: IMAGE_MODELS[provider][0].id, models: [], status: 'unavailable' };
    const { model, models } = settings;
    const status = !models.length ? 'unavailable' : preview ? 'ready' : !settings.enabled ? 'disabled' :
      settings.apiKey || defaults?.includes(provider) ? 'ready' : defaults === null ? 'unavailable' : 'unconfigured';
    return { provider, defaultModel: model, models, status };
  });
}

export async function saveImageSettings(provider: ImageProvider, settings: SiteImageSettings) {
  const file = settingsPath(provider);
  if (!file) throw new Error('Image settings file is not configured');
  if (!findImageModel(provider, settings.model) || !settings.models.includes(settings.model)) throw new Error('Invalid default image model');

  const temporaryFile = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryFile, `${JSON.stringify(settings)}\n`, { mode: 0o600, flag: 'wx' });
    await rename(temporaryFile, file);
  } finally {
    await rm(temporaryFile, { force: true });
  }
}
