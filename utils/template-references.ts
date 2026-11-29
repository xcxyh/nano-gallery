import { createClient } from '@/utils/supabase/server';
import { parseTemplateReference } from '@/utils/template-reference-paths';

type GalleryClient = Awaited<ReturnType<typeof createClient>>;

export function parseReferenceImage(value: string) {
  const match = /^data:(image\/(?:jpeg|png|webp|gif|avif|heic|heif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  return match ? { mimeType: match[1], data: match[2] } : null;
}

export async function readTemplateReference(client: GalleryClient, templateId: string, index: number) {
  const { data, error } = await client.rpc('template_reference_at', { template_id: templateId, image_index: index });
  if (error) throw new Error('Reference image lookup failed');
  return typeof data === 'string' ? data : null;
}

export async function resolveTemplateReferences(client: GalleryClient, images: string[]) {
  return Promise.all(images.map(async value => {
    const reference = parseTemplateReference(value);
    const image = reference ? await readTemplateReference(client, reference.templateId, reference.index) : value;
    if (!image || !parseReferenceImage(image)) throw new Error('Reference image unavailable');
    return image;
  }));
}
