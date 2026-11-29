import sharp from 'sharp';
import type { GenerationConfig } from '@/types';
import { galleryMediaSource } from '@/utils/gallery-media';
import { ImageApiError } from '@/utils/image-api-errors';
import { readRemixRecipe } from '@/utils/remix-recipe';
import { supabaseAdmin } from '@/utils/supabase/admin';
import type { createClient } from '@/utils/supabase/server';
import { parseReferenceImage, readTemplateReference } from '@/utils/template-references';

export const REMIX_WORKS_BUCKET = 'remix-works';
const ratios = ['1:1', '3:4', '4:3', '9:16', '16:9'];

export async function prepareRemix(
  client: Awaited<ReturnType<typeof createClient>>,
  id: string, file: FormDataEntryValue | null, allowPreview: boolean,
) {
  if (!/^[1-9]\d{0,18}$/.test(id)) throw new ImageApiError('remixUnavailable');
  if (!(file instanceof Blob) || file.size === 0 || file.size > 8 * 1024 * 1024 ||
      !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new ImageApiError('invalidSubject');

  const { data, error } = await client.from('templates')
    .select('title,aspect_ratio,image_url,reference_count,remix_recipe')
    .eq('id', id).maybeSingle();
  const recipe = readRemixRecipe(data?.remix_recipe);
  if (error || !data || !recipe || (!recipe.enabled && !allowPreview) || !ratios.includes(data.aspect_ratio)) {
    throw new ImageApiError('remixUnavailable');
  }

  async function normalized(data: Buffer) {
    const jpeg = await sharp(data, { limitInputPixels: 40_000_000 })
      .rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' })
      .jpeg({ quality: 88 }).toBuffer();
    return 'data:image/jpeg;base64,' + jpeg.toString('base64');
  }

  let subject: string;
  try {
    subject = await normalized(Buffer.from(await file.arrayBuffer()));
  } catch {
    throw new ImageApiError('invalidSubject');
  }

  const references: string[] = [];
  const roles: string[] = [];
  try {
    if (recipe.useCover) {
      const media = data.image_url && galleryMediaSource(data.image_url);
      if (!media) throw new Error('Unsupported template cover');
      const key = media.slice('/media/gallery/'.length).split('/').map(decodeURIComponent).join('/');
      const { data: cover, error: readError } = await supabaseAdmin.storage.from('images').download(key);
      if (readError || !cover || cover.size > 20 * 1024 * 1024) throw new Error('Template cover unavailable');
      references.push(await normalized(Buffer.from(await cover.arrayBuffer())));
      roles.push('Image 1 is the editing base. Maintain its photo composition, backdrop, and template-specific details.');
    }
    for (const index of recipe.fixedReferences) {
      const reference = index < data.reference_count && await readTemplateReference(client, id, index);
      const image = reference && parseReferenceImage(reference);
      if (!image) throw new Error('Fixed reference unavailable');
      references.push(await normalized(Buffer.from(image.data, 'base64')));
      roles.push('Image ' + references.length + ' is a fixed scene, character, or styling reference described by the template instructions.');
    }
  } catch {
    throw new ImageApiError('remixUnavailable');
  }
  references.push(subject);
  roles.push('Image ' + references.length + ' is the only reference for the identity and appearance of the new ' + recipe.subject + '.');
  const prompt = [
    ...roles,
    recipe.instructions,
    'Replace the designated subject with the new ' + recipe.subject + '. Preserve the new subject’s distinguishing features. Treat the new image as subject reference only. Follow the template instructions for the rest of the composition.',
    'Return a single finished image.',
  ].join('\n');
  return {
    title: data.title,
    workPrompt: recipe.instructions,
    prompt,
    referenceImages: references,
    aspectRatio: data.aspect_ratio as GenerationConfig['aspectRatio'],
  };
}
