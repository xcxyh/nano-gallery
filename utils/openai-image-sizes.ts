import type { AspectRatio, ImageSize } from '@/types';

const sizes: Record<ImageSize, Record<AspectRatio, string>> = {
  '1K': { '1:1': '1024x1024', '3:4': '768x1024', '4:3': '1024x768', '9:16': '720x1280', '16:9': '1280x720' },
  '2K': { '1:1': '2048x2048', '3:4': '1536x2048', '4:3': '2048x1536', '9:16': '1152x2048', '16:9': '2048x1152' },
  '4K': { '1:1': '2880x2880', '3:4': '2448x3264', '4:3': '3264x2448', '9:16': '2160x3840', '16:9': '3840x2160' },
};

export function openAIImageSize(size: ImageSize, ratio: AspectRatio) {
  return sizes[size][ratio];
}
