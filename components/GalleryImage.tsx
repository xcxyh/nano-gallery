'use client';

import { useState, type ComponentProps } from 'react';
import Image from 'next/image';
import { galleryMediaSource } from '@/utils/gallery-media';

type Props = Pick<ComponentProps<typeof Image>, 'alt' | 'sizes' | 'priority' | 'className' | 'onClick'> &
  { src: string } & ({ fill: true } | { width: number; height: number });

export default function GalleryImage({ src, alt, className, priority, onClick, ...layout }: Props) {
  const [failedSource, setFailedSource] = useState<string>();
  const optimized = src === failedSource ? null : galleryMediaSource(src);

  return optimized ? (
    <Image src={optimized} alt={alt} className={className} priority={priority} quality={72}
      onClick={onClick} onError={() => setFailedSource(src)} {...layout} />
  ) : (
    <img src={src} alt={alt} className={className} loading={priority ? 'eager' : 'lazy'}
      decoding="async" onClick={onClick} />
  );
}
