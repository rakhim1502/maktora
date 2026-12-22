import 'server-only';

import { cache } from 'react';
import { redirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * The signed-in user, verified on the server.
 *
 * `getClaims()` checks the JWT signature (locally with asymmetric project keys,
 * otherwise against Supabase Auth), so a forged or expired cookie is rejected.
 * Cached per request: layouts and pages can all ask without extra round trips.
 *
 * This is the ONLY way protected code learns who the user is. The proxy's
 * cookie check is a shortcut for anonymous visitors, never an authorization.
 */
export interface SessionUser {
  id: string;
  email: string | null;
}

export interface AuthState {
  user: SessionUser;
  /**
   * The account has two-step sign-in and this session has not passed the
   * second step yet (it knows only the password or the email link).
   */
  needsSecondStep: boolean;
  /** The session passed a second factor ("aal2"). The admin panel requires it. */
  passedSecondStep: boolean;
}

/**
 * Who is signed in and whether their session is complete. A session at
 * "aal2" passed a second factor. Below that, the database decides: once an
 * account has a verified factor, Row Level Security hides even its own
 * profile from a one-step session (migration 20261219100000), so a profile
 * that cannot be read means the second step is still owed. This costs one
 * small query, only for sessions below aal2, and cannot be fooled by editing
 * the session cookie.
 */
export const getAuthState = cache(async (): Promise<AuthState | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || typeof sub !== 'string' || sub.length === 0) return null;
  const email = data?.claims?.email;
  const user = { id: sub, email: typeof email === 'string' ? email : null };
  if (data?.claims?.aal === 'aal2') {
    return { user, needsSecondStep: false, passedSecondStep: true };
  }

  const profile = await supabase.from('profiles').select('id').eq('id', sub).maybeSingle();
  return {
    user,
    needsSecondStep: !profile.error && !profile.data,
    passedSecondStep: false,
  };
});

/**
 * The signed-in user whose session may act on their account, or null. A
 * session still owing its second step gets null here, like a visitor.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const state = await getAuthState();
  return state && !state.needsSecondStep ? state.user : null;
});

/**
 * For protected pages: returns the user, or redirects to sign-in (or to the
 * second step), which brings them back to `returnTo` afterwards.
 */
export async function requireUser(locale: Locale, returnTo: string): Promise<SessionUser> {
  const state = await getAuthState();
  if (!state) {
    redirect({ href: { pathname: '/login', query: { next: returnTo } }, locale });
  }
  if (state!.needsSecondStep) {
    redirect({ href: { pathname: '/login/verify', query: { next: returnTo } }, locale });
  }
  return state!.user;
}
