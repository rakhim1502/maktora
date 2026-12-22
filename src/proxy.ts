import createIntlMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { isProtectedPath } from '@/features/auth/routes';
import { routing } from '@/i18n/routing';
import {
  buildCsp,
  createNonce,
  isMiniAppEntry,
  MINI_APP_FRAME_ANCESTORS,
  needsNonce,
} from '@/lib/security/csp';
import { hasSupabaseAuthCookie, refreshSupabaseSession } from '@/lib/supabase/session';

const intlMiddleware = createIntlMiddleware(routing);

/**
 * Runs before every page request (see `config.matcher`).
 *
 * 1. Locale routing via next-intl. Accept-Language is stripped first so the
 *    product defaults to Uzbek for everyone; an explicit language choice is
 *    remembered through the NEXT_LOCALE cookie.
 * 2. Supabase session refresh for signed-in users only.
 * 3. A shortcut for protected pages: a visitor with no auth cookie at all is
 *    sent straight to sign-in (and back afterwards).
 * 4. The Content-Security-Policy (lib/security/csp.ts): with a fresh nonce on
 *    pages rendered per request, which Next.js reads from the request header
 *    and puts on its own scripts.
 *
 * This is not an authorization layer. Protected pages and every Server
 * Action / Route Handler verify the user themselves (lib/auth/session.ts).
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const english = /^\/en(?=\/|$)/.test(pathname);
  const unprefixed = english ? pathname.slice(3) || '/' : pathname;
  if (isProtectedPath(unprefixed) && !hasSupabaseAuthCookie(request)) {
    const login = new URL(english ? '/en/login' : '/login', request.url);
    login.searchParams.set('next', pathname + search);
    return NextResponse.redirect(login);
  }

  const nonce = needsNonce(unprefixed) ? createNonce() : null;
  const csp = buildCsp({
    nonce,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    dev: process.env.NODE_ENV === 'development',
    frameAncestors: isMiniAppEntry(unprefixed) ? MINI_APP_FRAME_ANCESTORS : [],
  });

  const headers = new Headers(request.headers);
  headers.delete('accept-language');
  headers.set('content-security-policy', csp);
  if (nonce) headers.set('x-nonce', nonce);
  const intlRequest = new NextRequest(request, { headers });

  const response = intlMiddleware(intlRequest);
  await refreshSupabaseSession(request, response);
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Everything except API routes, Next internals, Vercel internals and files
  // with an extension (images, fonts, robots.txt, …).
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
