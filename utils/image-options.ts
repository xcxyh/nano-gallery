import type { AspectRatio, ImageSize } from '@/types';
import { IMAGE_CREDITS } from '@/utils/image-credits';

export const IMAGE_ASPECT_RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9'] as const;
export const IMAGE_SIZES = ['1K', '2K', '4K'] as const;

export function isImageAspectRatio(value: unknown): value is AspectRatio {
  return IMAGE_ASPECT_RATIOS.some(ratio => ratio === value);
}

export const IMAGE_PROVIDERS = ['google', 'openai'] as const;
export type ImageProvider = typeof IMAGE_PROVIDERS[number];

// The original source values still work for callers that do not send a model selection.
export type ImageSource = 'site' | ImageProvider;
export type ImageSelection = { source: 'site' | 'personal'; provider: ImageProvider; model: string };

export type ImageModel = {
  id: string;
  label: string;
  credits: Partial<Record<ImageSize, number>>;
};

export const IMAGE_MODELS: Record<ImageProvider, readonly ImageModel[]> = {
  google: [
    { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1', credits: IMAGE_CREDITS },
    { id: 'gemini-3.1-flash-lite-image', label: 'Nano Banana 2 Lite', credits: { '1K': 10 } },
  ],
  openai: [
    { id: 'gpt-image-2.6-flare', label: 'GPT Image 2.6 Flare', credits: { '1K': 15, '2K': 20, '4K': 35 } },
    { id: 'gpt-image-2.6-sunburst', label: 'GPT Image 2.6 Sunburst', credits: { '1K': 20, '2K': 30, '4K': 50 } },
  ],
};

export type SiteImageOption = {
  provider: ImageProvider;
  defaultModel: string;
  models: string[];
  status: 'ready' | 'disabled' | 'unconfigured' | 'unavailable';
};

export function isImageProvider(value: unknown): value is ImageProvider {
  return value === 'google' || value === 'openai';
}

export function findImageModel(provider: ImageProvider, id: unknown) {
  return IMAGE_MODELS[provider].find(model => model.id === id);
}

export function isImageSelection(value: unknown): value is ImageSelection {
  if (!value || typeof value !== 'object') return false;
  const { source, provider, model } = value as Partial<ImageSelection>;
  return (source === 'site' || source === 'personal') && isImageProvider(provider) && Boolean(findImageModel(provider, model));
}
