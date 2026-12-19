import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { getPathname } from '@/i18n/navigation';
import { isSupabaseConfigured } from '@/lib/env';
import { safeNextPath } from '@/lib/security/redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const OTP_TYPES: readonly EmailOtpType[] = [
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
];

/** The language of a localized path: "/en/…" is English, anything else Uzbek. */
function localeOf(path: string): 'uz' | 'en' {
  return /^\/en(?:[/?#]|$)/.test(path) ? 'en' : 'uz';
}

/**
 * Lands every email link (confirm sign-up, sign-in link, password reset, email
 * change) and OAuth return. Verifies on the server, which sets the session
 * cookie, then redirects to `next` — same-site paths only.
 *
 * Failures go to sign-in with `?error=link` (or `oauth`); the page explains.
 * Nothing about the failure (token, code, reason) is logged or echoed.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get('next'), '/dashboard');
  const locale = localeOf(next);

  const fail = (reason: 'link' | 'oauth') => {
    const login = getPathname({ href: { pathname: '/login', query: { error: reason } }, locale });
    return NextResponse.redirect(new URL(login, request.url));
  };

  if (!isSupabaseConfigured()) return fail('link');

  const tokenHash = params.get('token_hash');
  const type = params.get('type') as EmailOtpType | null;
  const code = params.get('code');

  // The provider sent the user back with an error (cancelled, denied…).
  if (params.get('error')) return fail('oauth');

  const supabase = await createSupabaseServerClient();

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return fail('link');
  } else if (code) {
    // PKCE: works only in the browser that started the flow. An email link
    // opened elsewhere fails here even though Supabase already confirmed the
    // address, so the page suggests simply signing in.
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail('link');
  } else {
    return fail('link');
  }

  return NextResponse.redirect(new URL(next, request.url));
}
