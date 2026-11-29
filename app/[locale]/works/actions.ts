'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { PUBLIC_GALLERY_TAG } from '@/utils/gallery-templates';
import { REMIX_WORKS_BUCKET } from '@/utils/remix-generation';
import { supabaseAdmin } from '@/utils/supabase/admin';
import { createClient } from '@/utils/supabase/server';

export async function publishRemixWork(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) return false;
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return false;
  const { data: work } = await client.from('remix_works').select('object_path,published_template_id')
    .eq('id', id).eq('owner_id', user.id).maybeSingle();
  if (!work) return false;
  if (work.published_template_id) return true;

  const { data: image } = await supabaseAdmin.storage.from(REMIX_WORKS_BUCKET).download(work.object_path);
  if (!image || !/^image\/(jpeg|png|webp)$/.test(image.type)) return false;
  const key = work.object_path;
  const bucket = supabaseAdmin.storage.from('images');
  const { error: uploadError } = await bucket.upload(key, image, { contentType: image.type, upsert: true });
  if (uploadError) return false;

  const { data: published, error } = await supabaseAdmin.rpc('publish_remix_work', {
    work_id: id, user_id: user.id, cover_url: bucket.getPublicUrl(key).data.publicUrl
  });
  if (error || !published) return false;
  revalidateTag(PUBLIC_GALLERY_TAG);
  revalidatePath('/[locale]/works', 'page');
  revalidatePath('/[locale]', 'page');
  return true;
}
