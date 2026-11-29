import { createClient } from '@/utils/supabase/server';
import { supabaseAdmin } from '@/utils/supabase/admin';

export async function isGalleryAdmin() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return false;

  const { data } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return data?.role === 'admin';
}
