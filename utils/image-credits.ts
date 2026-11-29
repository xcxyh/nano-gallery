import type { ImageSize } from '@/types';

export const CREDITS_PER_YUAN = 10;
export const STANDARD_IMAGE_CREDITS = 1.5 * CREDITS_PER_YUAN;
export const IMAGE_CREDITS: Record<ImageSize, number> = {
  '1K': STANDARD_IMAGE_CREDITS,
  '2K': STANDARD_IMAGE_CREDITS,
  '4K': 27,
};
export const DEFAULT_USER_CREDITS = 3 * STANDARD_IMAGE_CREDITS;

export function imageCreditCost(size: unknown): number | undefined {
  if (size === '1K' || size === '2K' || size === '4K') return IMAGE_CREDITS[size];
}
