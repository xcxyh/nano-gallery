import type { ImageSelection, ImageSource } from '@/utils/image-options';
import type { RemixInput, RemixSubject } from '@/utils/remix-recipe';

export interface User {
  id: string;
  name: string;
  avatar: string;
  role: 'user' | 'admin';
  credits: number;
}

export interface Template {
  id: string;
  title: string;
  prompt: string;
  aspectRatio: AspectRatio;
  imageUrl?: string;
  referenceImage?: string; // Base64
  referenceImages?: string[]; // Multiple reference images (Base64)
  author?: string;
  ownerId?: string; // 'system' or user.id
  isPublished?: boolean;
  status?: 'pending' | 'approved' | 'rejected';
}

export type TemplateSummary = Omit<Template, 'prompt' | 'referenceImage' | 'referenceImages'> & {
  referenceCount: number;
  remixInput: RemixInput;
  remixRequiresSubject: boolean;
  remixSubject?: RemixSubject;
};

export type AspectRatio = "1:1" | "3:4" | "4:3" | "9:16" | "16:9";
export type ImageSize = "1K" | "2K" | "4K";

export interface GenerationConfig {
  prompt: string;
  aspectRatio: AspectRatio;
  imageSize: ImageSize;
  imageCount?: number;
  source?: ImageSource;
  imageSelection?: ImageSelection;
  referenceImage?: string;
  referenceImages?: string[]; // Multiple reference images (Base64)
}

export interface SessionPayload {
  user: User;
  expires: Date;
}
