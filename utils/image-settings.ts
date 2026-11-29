import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

const DEFAULT_MODEL = 'gemini-3-pro-image';

export type ImageSettings = { enabled: boolean; model: string; apiKey: string };

function settingsPath() {
  const file = process.env.IMAGE_SETTINGS_FILE;
  return file && isAbsolute(file) ? file : null;
}

export function validImageModel(model: string) {
  return /^[a-z0-9][a-z0-9_.-]{0,99}$/i.test(model);
}

export function validImageKey(key: string) {
  return /^[A-Za-z0-9_.-]{10,256}$/.test(key) && !/placeholder|^your_/i.test(key);
}

export async function getImageSettings(): Promise<ImageSettings> {
  const rawKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  const fallback = { enabled: true, model: DEFAULT_MODEL, apiKey: validImageKey(rawKey) ? rawKey : '' };
  const file = settingsPath();
  if (!file) return fallback;

  try {
    const saved = JSON.parse(await readFile(file, 'utf8')) as Partial<ImageSettings>;
    if (typeof saved.enabled !== 'boolean' || typeof saved.model !== 'string' || !validImageModel(saved.model)
      || (saved.apiKey !== '' && (typeof saved.apiKey !== 'string' || !validImageKey(saved.apiKey)))) {
      throw new Error('Invalid image settings file');
    }
    return { enabled: saved.enabled, model: saved.model, apiKey: saved.apiKey };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw error;
  }
}

export async function saveImageSettings(settings: ImageSettings) {
  const file = settingsPath();
  if (!file) throw new Error('Image settings file is not configured');

  const temporaryFile = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryFile, `${JSON.stringify(settings)}\n`, { mode: 0o600, flag: 'wx' });
    await rename(temporaryFile, file);
  } finally {
    await rm(temporaryFile, { force: true });
  }
}
