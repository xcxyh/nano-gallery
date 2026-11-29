import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { User } from '@/types';
import { supabaseAdmin } from '@/utils/supabase/admin';
import { extractUsernameFromEmail, normalizeEmail } from '@/utils/username';
import { DEFAULT_USER_CREDITS } from '@/utils/image-credits';

type ProfileRecord = {
  id: string;
  name: string | null;
  role: 'user' | 'admin';
  credits: number | null;
};

type EnsureUserProfileOptions = {
  fallbackName?: string;
  role?: 'user' | 'admin';
  credits?: number;
};

function buildAvatar(displayName: string) {
  return `https://api.dicebear.com/7.x/avataaars/svg?seed=${displayName}`;
}

function getDisplayName(user: SupabaseUser, fallbackName?: string) {
  const metadataName =
    user.user_metadata?.name ||
    user.user_metadata?.full_name ||
    user.user_metadata?.user_name;

  if (typeof metadataName === 'string' && metadataName.trim()) {
    return metadataName.trim();
  }

  if (fallbackName?.trim()) {
    return fallbackName.trim();
  }

  if (user.email) {
    return extractUsernameFromEmail(normalizeEmail(user.email));
  }

  return 'User';
}

export async function ensureUserProfile(
  user: SupabaseUser,
  options: EnsureUserProfileOptions = {}
): Promise<ProfileRecord> {
  const fallbackName = getDisplayName(user, options.fallbackName);
  const role = options.role ?? 'user';
  const credits = options.credits ?? DEFAULT_USER_CREDITS;

  const readProfile = () => supabaseAdmin.from('profiles')
    .select('id, name, role, credits').eq('id', user.id).maybeSingle();
  const { data: existing, error: readError } = await readProfile();
  if (readError) throw readError;

  if (existing) {
    return { ...existing, name: existing.name ?? fallbackName, role: existing.role || role };
  }

  // Another request may create the profile at the same time. Keep its roles and credits.
  const { error: createError } = await supabaseAdmin.from('profiles')
    .upsert({ id: user.id, name: fallbackName, role, credits }, { ignoreDuplicates: true });
  if (createError) throw createError;

  const { data, error } = await readProfile();
  if (error || !data) throw error ?? new Error('Failed to ensure user profile.');
  return { ...data, name: data.name ?? fallbackName, role: data.role || role };
}

export function toAppUser(user: SupabaseUser, profile: ProfileRecord): User {
  const displayName = profile.name || getDisplayName(user);

  return {
    id: user.id,
    name: displayName,
    avatar: buildAvatar(displayName),
    role: profile.role,
    credits: profile.credits ?? DEFAULT_USER_CREDITS
  };
}

export function getProvidersForUser(user: Pick<SupabaseUser, 'app_metadata' | 'identities'>) {
  const providers = new Set<string>();

  for (const provider of user.app_metadata?.providers ?? []) {
    if (typeof provider === 'string' && provider) {
      providers.add(provider);
    }
  }

  for (const identity of user.identities ?? []) {
    if (identity.provider) {
      providers.add(identity.provider);
    }
  }

  if (user.app_metadata?.provider) {
    providers.add(user.app_metadata.provider);
  }

  return providers;
}

export async function findAuthUserByEmail(email: string) {
  const normalizedEmail = normalizeEmail(email);
  let page = 1;
  const perPage = 200;

  while (true) {
    const response = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage
    });

    if (response.error) {
      throw response.error;
    }

    const users = response.data.users as SupabaseUser[];
    const matchedUser = users.find((user) => normalizeEmail(user.email || '') === normalizedEmail);
    if (matchedUser) {
      return matchedUser;
    }

    const nextPage = 'nextPage' in response.data ? response.data.nextPage : null;

    if (!nextPage || users.length < perPage) {
      return null;
    }

    page = nextPage;
  }
}

export function getSafeRedirectPath(
  nextPath: string | null,
  fallbackPath = '/zh',
  allowedPrefixes: string[] = []
) {
  if (!nextPath || !nextPath.startsWith('/') || nextPath.startsWith('//')) {
    return fallbackPath;
  }

  const isAllowedPath =
    allowedPrefixes.length === 0 ||
    allowedPrefixes.some((prefix) => nextPath === prefix || nextPath.startsWith(`${prefix}/`));

  return isAllowedPath ? nextPath : fallbackPath;
}
