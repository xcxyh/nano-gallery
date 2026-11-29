import type { AspectRatio } from '@/types';

export const IMAGE_ASPECT_RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9'] as const;
export const IMAGE_SIZES = ['1K', '2K', '4K'] as const;

export function isImageAspectRatio(value: unknown): value is AspectRatio {
  return IMAGE_ASPECT_RATIOS.some(ratio => ratio === value);
}

export const PERSONAL_IMAGE_MODELS = {
  google: 'gemini-3-pro-image',
  openai: 'gpt-image-2.6-flare',
} as const;

export type ImageProvider = keyof typeof PERSONAL_IMAGE_MODELS;
export type ImageSource = 'site' | ImageProvider;

export function isImageProvider(value: unknown): value is ImageProvider {
  return value === 'google' || value === 'openai';
}
