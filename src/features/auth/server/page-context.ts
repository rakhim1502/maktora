import 'server-only';

import { redirect } from 'next/navigation';
import { getPathname } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getAuthState } from '@/lib/auth/session';
import { safeNextPath } from '@/lib/security/redirect';

export type AuthSearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Shared by the sign-in and registration pages: sends signed-in visitors on to
 * where they were going, and reads the safe `next` path and any `error` that
 * the confirm route reported.
 */
export async function authPageContext(locale: Locale, searchParams: AuthSearchParams) {
  const params = await searchParams;
  const rawNext = typeof params.next === 'string' ? params.next : undefined;
  const next = rawNext ? safeNextPath(rawNext, '') || undefined : undefined;

  const state = await getAuthState();
  if (state?.needsSecondStep) {
    const verify = getPathname({ href: '/login/verify', locale });
    redirect(next ? `${verify}?next=${encodeURIComponent(next)}` : verify);
  }
  if (state) {
    // `next` and getPathname() are already localized, so use the plain redirect.
    redirect(next ?? getPathname({ href: '/dashboard', locale }));
  }

  const raw = params.error;
  const error: 'link' | 'oauth' | null = raw === 'link' || raw === 'oauth' ? raw : null;
  return { next, error };
}
