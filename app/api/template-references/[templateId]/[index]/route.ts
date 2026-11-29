import sharp from 'sharp';
import { createClient } from '@/utils/supabase/server';
import { parseTemplateReference } from '@/utils/template-reference-paths';
import { parseReferenceImage, readTemplateReference } from '@/utils/template-references';
import { viewerCanEditTemplates } from '@/utils/template-membership';

export async function GET(_request: Request, { params }: { params: { templateId: string; index: string } }) {
  const reference = parseTemplateReference(`/api/template-references/${params.templateId}/${params.index}`);
  if (!reference) return new Response(null, { status: 404 });

  try {
    const client = await createClient();
    if (!await viewerCanEditTemplates(client)) return new Response(null, { status: 403 });
    const value = await readTemplateReference(client, reference.templateId, reference.index);
    const image = value && parseReferenceImage(value);
    if (!image) return new Response(null, { status: 404 });

    const thumbnail = await sharp(Buffer.from(image.data, 'base64'), { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();

    return new Response(new Uint8Array(thumbnail), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' }
    });
  } catch {
    return new Response(null, { status: 500 });
  }
}
