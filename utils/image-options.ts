export const PERSONAL_IMAGE_MODELS = {
  google: 'gemini-3-pro-image',
  openai: 'gpt-image-2.6-flare',
} as const;

export type ImageProvider = keyof typeof PERSONAL_IMAGE_MODELS;
export type ImageSource = 'site' | ImageProvider;

export function isImageProvider(value: unknown): value is ImageProvider {
  return value === 'google' || value === 'openai';
}
