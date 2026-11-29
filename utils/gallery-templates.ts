import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import type { Template, TemplateSummary } from '@/types';
import { backendFetch } from '@/utils/supabase/transport';
import { inferRemixSubject, isRemixSubject } from '@/utils/remix-recipe';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const anonymous = createClient(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key', {
  global: { fetch: backendFetch(supabaseUrl) },
  auth: { persistSession: false, autoRefreshToken: false },
});

export const PUBLIC_GALLERY_TAG = 'public-gallery';
export const GALLERY_PAGE_SIZE = 20;

export const TEMPLATE_SUMMARY_FIELDS = 'id, title, aspect_ratio, image_url, author, owner_id, is_published, status, remix_subject, remix_input, remix_requires_subject';

export function toTemplateSummary(row: {
  id: string | number;
  title: string;
  aspect_ratio: Template['aspectRatio'];
  image_url: string;
  author: string;
  owner_id: string;
  is_published: boolean;
  status: Template['status'];
  reference_count?: number;
  remix_subject?: unknown;
  remix_input?: unknown;
  remix_requires_subject?: boolean;
}): TemplateSummary {
  return {
    id: row.id.toString(),
    title: row.title,
    aspectRatio: row.aspect_ratio,
    imageUrl: row.image_url,
    referenceCount: row.reference_count ?? 0,
    remixInput: row.remix_input === 'text' ? 'text' : 'image',
    remixRequiresSubject: row.remix_requires_subject === true,
    remixSubject: isRemixSubject(row.remix_subject) ? row.remix_subject : inferRemixSubject(row.title),
    author: row.author,
    ownerId: row.owner_id,
    isPublished: row.is_published,
    status: row.status
  };
}

export async function listPublicTemplates(page = 1, limit = GALLERY_PAGE_SIZE, search = '') {
  const size = Math.min(40, Math.max(1, Math.trunc(limit) || GALLERY_PAGE_SIZE));
  const from = (Math.max(1, Math.trunc(page) || 1) - 1) * size;
  const term = search.trim().slice(0, 100);
  let query = anonymous.from('templates').select(TEMPLATE_SUMMARY_FIELDS).eq('status', 'approved').eq('is_published', true);
  if (term) query = query.ilike('title', '%' + term + '%');
  const { data, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(from, from + size - 1);
  if (error) throw new Error('Could not read public templates');
  return data.map(toTemplateSummary);
}

export const getGalleryFirstPage = unstable_cache(() => listPublicTemplates(), ['gallery-first-page-remix-requirements'], {
  tags: [PUBLIC_GALLERY_TAG],
  revalidate: 30,
});
