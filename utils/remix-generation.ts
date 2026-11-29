import sharp from 'sharp';
import { galleryMediaSource } from '@/utils/gallery-media';
import { ImageApiError } from '@/utils/image-api-errors';
import { isImageAspectRatio } from '@/utils/image-options';
import { inferRemixSubject, readRemixRecipe, REMIX_CHANGES_LIMIT } from '@/utils/remix-recipe';
import { supabaseAdmin } from '@/utils/supabase/admin';
import type { createClient } from '@/utils/supabase/server';
import { parseReferenceImage, readInternalTemplateReference } from '@/utils/template-references';

export const REMIX_WORKS_BUCKET = 'remix-works';

export async function prepareRemix(
  client: Awaited<ReturnType<typeof createClient>>,
  id: string, input: FormData, allowPreview: boolean,
) {
  if (!/^[1-9]\d{0,18}$/.test(id)) throw new ImageApiError('remixUnavailable');
  const fileValue = input.get('subject');
  const file = fileValue instanceof Blob ? fileValue : null;
  const changesValue = input.get('changes');
  if (changesValue !== null && typeof changesValue !== 'string') throw new ImageApiError('invalidRemixChanges');
  const changes = typeof changesValue === 'string' ? changesValue.trim() : '';
  if (changes.length > REMIX_CHANGES_LIMIT) throw new ImageApiError('invalidRemixChanges');
  if (fileValue !== null && (!file || file.size === 0 || file.size > 8 * 1024 * 1024 ||
      !/^image\/(jpeg|png|webp)$/.test(file.type))) throw new ImageApiError('invalidSubject');
  if (!file && !changes) throw new ImageApiError('remixInputRequired');

  const { data, error } = await client.from('templates')
    .select('title,aspect_ratio,image_url,remix_requires_subject').eq('id', id).maybeSingle();
  if (error || !data || !isImageAspectRatio(data.aspect_ratio)) throw new ImageApiError('remixUnavailable');
  if (data.remix_requires_subject && !file) throw new ImageApiError('remixSubjectRequired');

  const { data: details, error: detailsError } = await supabaseAdmin.from('templates')
    .select('prompt,reference_count,remix_recipe').eq('id', id).maybeSingle();
  if (detailsError || !details) throw new ImageApiError('remixUnavailable');

  const configured = readRemixRecipe(details.remix_recipe);
  const recipe = configured && (configured.enabled || allowPreview) ? configured : null;
  const subject = recipe?.subject ?? inferRemixSubject(data.title);
  const stylePrompt = details.prompt?.trim();
  const useCover = recipe?.useCover ?? (Boolean(file) || !stylePrompt);
  const coverSource = useCover && data.image_url && galleryMediaSource(data.image_url);
  if ((recipe?.useCover && !coverSource) || (!recipe && !stylePrompt && !coverSource)) throw new ImageApiError('remixUnavailable');

  async function normalized(data: Buffer) {
    const jpeg = await sharp(data, { limitInputPixels: 40_000_000 })
      .rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' })
      .jpeg({ quality: 88 }).toBuffer();
    return 'data:image/jpeg;base64,' + jpeg.toString('base64');
  }

  const references: string[] = [];
  const roles: string[] = [];
  try {
    if (coverSource) {
      const key = coverSource.slice('/media/gallery/'.length).split('/').map(decodeURIComponent).join('/');
      const { data: cover, error: readError } = await supabaseAdmin.storage.from('images').download(key);
      if (readError || !cover || cover.size > 20 * 1024 * 1024) throw new Error('Template cover unavailable');
      references.push(await normalized(Buffer.from(await cover.arrayBuffer())));
      roles.push('Image 1 is the template example. Preserve its visual style and the composition and details that the requested changes leave in place.');
    }
    for (const index of recipe?.fixedReferences ?? []) {
      const reference = index < details.reference_count && await readInternalTemplateReference(id, index);
      const image = reference && parseReferenceImage(reference);
      if (!image) throw new Error('Fixed reference unavailable');
      references.push(await normalized(Buffer.from(image.data, 'base64')));
      roles.push('Image ' + references.length + ' is a fixed scene, character, or styling reference described by the template instructions.');
    }
  } catch {
    throw new ImageApiError('remixUnavailable');
  }

  if (file) {
    try {
      references.push(await normalized(Buffer.from(await file.arrayBuffer())));
    } catch {
      throw new ImageApiError('invalidSubject');
    }
    roles.push(`Image ${references.length} is the user's reference. Use it for the new ${subject} and preserve its distinguishing features unless the requested changes assign it a different role.`);
  } else {
    roles.push('Resolve any template mentions of an uploaded subject using the requested changes and the other template context.');
  }

  const prompt = [
    'Create one finished remix. Preserve the template’s visual style, medium, palette, lighting, texture, and design treatment by default.',
    ...roles,
    stylePrompt && 'Template brief: ' + JSON.stringify(stylePrompt),
    recipe && 'Template remix instructions: ' + JSON.stringify(recipe.instructions),
    changes
      ? 'Apply these requested changes to the result. Explicit changes take precedence over conflicting details in the template. Requested changes: ' + JSON.stringify(changes)
      : 'Replace only the designated subject with the uploaded reference and keep the remaining composition and style.',
    'Only render text that belongs in the design. Keep the production instructions out of the image.',
  ].filter(Boolean).join('\n');
  return {
    title: data.title,
    workPrompt: changes || 'Recreate the composition and style of the example with the uploaded ' + subject + '.',
    prompt,
    referenceImages: references,
    aspectRatio: data.aspect_ratio,
  };
}
