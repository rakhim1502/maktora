import 'server-only';

import { notFound } from 'next/navigation';
import { cache } from 'react';
import { adminRoutes } from '@/config/routes';
import { getPathname, redirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getAuthState, type SessionUser } from '@/lib/auth/session';
import { getAdminAccounts } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Who may use the admin panel. All of these, checked on the server for every
 * page and every action:
 *
 * 1. a verified session (getClaims);
 * 2. the account is named in ADMIN_ACCOUNTS, by its id or by its address as
 *    Supabase Auth has it NOW, confirmed (not the session's older copy);
 * 3. the session passed two-step sign-in, so a stolen password is not enough.
 *
 * To anyone else the panel does not exist: they get "page not found".
 */
export type AdminAccess =
  | { state: 'signedOut' }
  | { state: 'secondStepOwed' }
  | { state: 'denied' }
  | { state: 'twoStepRequired'; user: SessionUser }
  | { state: 'allowed'; user: SessionUser };

export function isAdminAccount(
  account: { id: string; email?: string | null; email_confirmed_at?: string | null },
  admins: ReadonlySet<string>,
): boolean {
  if (admins.has(account.id.toLowerCase())) return true;
  return Boolean(
    account.email && account.email_confirmed_at && admins.has(account.email.toLowerCase()),
  );
}

export const getAdminAccess = cache(async (): Promise<AdminAccess> => {
  const admins = getAdminAccounts();
  const auth = await getAuthState();
  if (!auth) return { state: 'signedOut' };
  if (auth.needsSecondStep) return { state: 'secondStepOwed' };
  if (admins.size === 0) return { state: 'denied' };

  let account;
  try {
    const { data } = await createAdminClient().auth.admin.getUserById(auth.user.id);
    account = data.user;
  } catch {
    return { state: 'denied' };
  }
  if (!account || !isAdminAccount(account, admins)) return { state: 'denied' };
  if (!auth.passedSecondStep) return { state: 'twoStepRequired', user: auth.user };
  return { state: 'allowed', user: auth.user };
});

/** For Server Actions: the admin, or null. */
export async function getAdmin(): Promise<SessionUser | null> {
  const access = await getAdminAccess();
  return access.state === 'allowed' ? access.user : null;
}

/** For the panel's pages: the admin, or a redirect, or "page not found". */
export async function requireAdmin(
  locale: Locale,
  returnTo: string = adminRoutes.overview,
): Promise<SessionUser> {
  const access = await getAdminAccess();
  const next = getPathname({ href: returnTo, locale });
  if (access.state === 'allowed') return access.user;
  if (access.state === 'signedOut')
    redirect({ href: { pathname: '/login', query: { next } }, locale });
  if (access.state === 'secondStepOwed')
    redirect({ href: { pathname: '/login/verify', query: { next } }, locale });
  if (access.state === 'twoStepRequired') redirect({ href: adminRoutes.twoStep, locale });
  notFound();
}
