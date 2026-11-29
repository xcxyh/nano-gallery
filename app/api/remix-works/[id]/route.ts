import { createClient } from '@/utils/supabase/server';
import { supabaseAdmin } from '@/utils/supabase/admin';
import { REMIX_WORKS_BUCKET } from '@/utils/remix-generation';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return new Response(null, { status: 404 });
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return new Response(null, { status: 404 });
  const { data: work } = await client.from('remix_works').select('object_path')
    .eq('id', params.id).eq('owner_id', user.id).maybeSingle();
  if (!work) return new Response(null, { status: 404 });

  const { data, error } = await supabaseAdmin.storage.from(REMIX_WORKS_BUCKET).download(work.object_path);
  if (error || !data) return new Response(null, { status: 404 });
  return new Response(data, {
    headers: {
      'Content-Type': /^image\/(jpeg|png|webp)$/.test(data.type) ? data.type : 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
