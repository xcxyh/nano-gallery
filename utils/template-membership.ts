import { supabaseAdmin } from '@/utils/supabase/admin';
import type { createClient } from '@/utils/supabase/server';

export async function hasTemplateMembership(userId: string, role: string) {
  if (role === 'admin') return true;
  const { data } = await supabaseAdmin.from('gallery_memberships').select('user_id')
    .eq('user_id', userId).gt('valid_until', new Date().toISOString()).maybeSingle();
  return Boolean(data);
}

export async function viewerCanEditTemplates(client: Awaited<ReturnType<typeof createClient>>) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) return false;
  const { data: profile } = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return profile ? hasTemplateMembership(user.id, profile.role) : false;
}
