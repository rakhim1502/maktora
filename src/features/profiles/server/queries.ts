import 'server-only';

import { cache } from 'react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { ProfileRow } from '@/types/database';

export type DeskProfile = Pick<
  ProfileRow,
  'display_name' | 'timezone' | 'locale' | 'signature_style' | 'analytics_level'
>;

/** The signed-in user's own profile (RLS: a user can read only their own row). */
export const getOwnProfile = cache(async (userId: string): Promise<DeskProfile | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, timezone, locale, signature_style, analytics_level')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error('Could not load the profile.');
  return data;
});
