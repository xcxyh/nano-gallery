'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { isGalleryAdmin } from '@/utils/admin';
import { PUBLIC_GALLERY_TAG } from '@/utils/gallery-templates';
import { galleryMediaSource } from '@/utils/gallery-media';
import { readRemixRecipe } from '@/utils/remix-recipe';
import { supabaseAdmin } from '@/utils/supabase/admin';

export async function saveRemixRecipe(id: string, form: FormData) {
  if (!await isGalleryAdmin()) return 'forbidden';
  if (!/^[1-9]\d{0,18}$/.test(id)) return 'invalidRecipe';
  const references = form.getAll('fixed');
  if (!references.every(value => typeof value === 'string' && /^\d{1,5}$/.test(value))) return 'invalidRecipe';
  const recipe = readRemixRecipe({
    enabled: form.get('enabled') === 'on',
    subject: form.get('subject'),
    instructions: form.get('instructions'),
    useCover: form.get('useCover') === 'on',
    fixedReferences: references.map(Number),
  });
  if (!recipe) return 'invalidRecipe';

  const { data } = await supabaseAdmin.from('templates').select('image_url,reference_count').eq('id', id).maybeSingle();
  if (!data || (recipe.useCover && (!data.image_url || !galleryMediaSource(data.image_url))) ||
      recipe.fixedReferences.some(index => index >= data.reference_count)) return 'invalidRecipe';

  const { error } = await supabaseAdmin.from('templates').update({
    remix_recipe: recipe,
    remix_requires_subject: form.get('requiresSubject') === 'on',
  }).eq('id', id);
  if (error) return 'generationFailed';
  revalidateTag(PUBLIC_GALLERY_TAG);
  revalidatePath('/[locale]/admin/templates/[id]/remix','page');
  revalidatePath('/[locale]', 'page');
  return 'savedRecipe';
}
