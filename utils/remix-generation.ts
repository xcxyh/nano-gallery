import sharp from 'sharp';
import { galleryMediaSource } from '@/utils/gallery-media';
import { ImageApiError } from '@/utils/image-api-errors';
import { isImageAspectRatio } from '@/utils/image-options';
import { inferRemixSubject, readRemixRecipe } from '@/utils/remix-recipe';
import { supabaseAdmin } from '@/utils/supabase/admin';
import type { createClient } from '@/utils/supabase/server';
import { parseReferenceImage, readInternalTemplateReference } from '@/utils/template-references';

export const REMIX_WORKS_BUCKET = 'remix-works';

export async function prepareRemix(
  client: Awaited<ReturnType<typeof createClient>>,
  id: string, file: FormDataEntryValue | null, allowPreview: boolean,
) {
  if (!/^[1-9]\d{0,18}$/.test(id)) throw new ImageApiError('remixUnavailable');
  if (!(file instanceof Blob) || file.size === 0 || file.size > 8 * 1024 * 1024 ||
      !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new ImageApiError('invalidSubject');

  const { data, error } = await client.from('templates')
    .select('title,aspect_ratio,image_url').eq('id', id).maybeSingle();
  if (error || !data || !isImageAspectRatio(data.aspect_ratio)) throw new ImageApiError('remixUnavailable');

  const { data: details, error: detailsError } = await supabaseAdmin.from('templates')
    .select('prompt,reference_count,remix_recipe').eq('id', id).maybeSingle();
  if (detailsError || !details) throw new ImageApiError('remixUnavailable');

  const coverSource = data.image_url && galleryMediaSource(data.image_url);
  const configured = readRemixRecipe(details.remix_recipe);
  const recipe = configured && (configured.enabled || allowPreview) ? configured : {
    subject: inferRemixSubject(data.title),
    instructions: coverSource
      ? 'Preserve the base image’s framing, environment, lighting, and art direction. Replace only the main foreground subject that matches the uploaded subject type. Keep the other subjects and their positions in the scene.'
      : 'Create a new image in the composition and style described below. Use this description only for framing, lighting, environment and style; the subject reference overrides any description of the original subject.\n' + (details.prompt ?? ''),
    useCover: Boolean(coverSource),
    fixedReferences: [],
  };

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
      const media = coverSource;
      if (!media) throw new Error('Unsupported template cover');
      const key = media.slice('/media/gallery/'.length).split('/').map(decodeURIComponent).join('/');
      const { data: cover, error: readError } = await supabaseAdmin.storage.from('images').download(key);
      if (readError || !cover || cover.size > 20 * 1024 * 1024) throw new Error('Template cover unavailable');
      references.push(await normalized(Buffer.from(await cover.arrayBuffer())));
      roles.push('Image 1 is the editing base. Maintain its photo composition, backdrop, and template-specific details.');
    }
    for (const index of recipe.fixedReferences) {
      const reference = index < details.reference_count && await readInternalTemplateReference(id, index);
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
    workPrompt: 'Recreate the composition and style of the example with the uploaded ' + recipe.subject + '.',
    prompt,
    referenceImages: references,
    aspectRatio: data.aspect_ratio,
  };
}
