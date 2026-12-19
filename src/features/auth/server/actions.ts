'use server';

import { isAuthApiError, type AuthError } from '@supabase/supabase-js';
import { getLocale } from 'next-intl/server';
import { redirect as nextRedirect } from 'next/navigation';
import type { z } from 'zod';
import { getPathname, redirect } from '@/i18n/navigation';
import { isLocale, type Locale } from '@/i18n/routing';
import {
  getEnabledOAuthProviders,
  getPublicEnv,
  isSupabaseConfigured,
  type OAuthProvider,
} from '@/lib/env';
import { safeNextPath } from '@/lib/security/redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { checkRateLimit, clientIp, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { CONFIRM_ROUTE } from '../routes';
import {
  forgotPasswordSchema,
  registerSchema,
  signInSchema,
  timezoneSchema,
  toValidationCode,
  updatePasswordSchema,
  type ValidationCode,
} from '../schemas';

/**
 * Account actions (A7) on Supabase Auth.
 *
 * Every input is validated here again (the browser check is a convenience).
 * Results never reveal whether an email has an account: "we sent a link" is
 * said for unknown addresses too, which is also what Supabase does.
 * Successful sign-ins redirect (that throws, so it never returns).
 */

export type AuthErrorCode =
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'accountExists'
  | 'rateLimited'
  | 'sessionExpired'
  | 'emailUnavailable'
  | 'unavailable'
  | 'generic';

export type AuthActionResult =
  | { status: 'invalid'; fieldErrors: Partial<Record<string, ValidationCode>> }
  | { status: 'error'; code: AuthErrorCode }
  | { status: 'sent'; kind: 'magicLink' | 'verify' | 'reset'; email: string };

function invalid(error: z.ZodError): AuthActionResult {
  const fieldErrors: Partial<Record<string, ValidationCode>> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? '');
    const code = toValidationCode(issue.message);
    if (field && code && !fieldErrors[field]) fieldErrors[field] = code;
  }
  return { status: 'invalid', fieldErrors };
}

const fail = (code: AuthErrorCode): AuthActionResult => ({ status: 'error', code });
const fieldError = (field: string, code: ValidationCode): AuthActionResult => ({
  status: 'invalid',
  fieldErrors: { [field]: code },
});

/** Maps a Supabase Auth error to what the form may say. Never echoes the raw message. */
function mapAuthError(error: AuthError): AuthActionResult {
  const code = isAuthApiError(error) ? error.code : error.code;
  const status = error.status ?? 0;
  switch (code) {
    case 'invalid_credentials':
      return fail('invalidCredentials');
    case 'email_not_confirmed':
      return fail('emailNotConfirmed');
    case 'weak_password':
      return fieldError('password', 'passwordWeak');
    case 'same_password':
      return fieldError('password', 'passwordSame');
    case 'email_address_invalid':
      return fieldError('email', 'emailInvalid');
    case 'user_already_exists':
    case 'email_exists':
      return fail('accountExists');
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return fail('rateLimited');
    case 'signup_disabled':
    case 'email_provider_disabled':
      return fail('unavailable');
    case 'session_not_found':
    case 'session_expired':
      return fail('sessionExpired');
  }
  if (status === 429) return fail('rateLimited');
  // 5xx while sending mail: the email hook or provider failed.
  if (status >= 500) return fail('emailUnavailable');
  return fail('generic');
}

async function currentLocale(): Promise<Locale> {
  const locale = await getLocale();
  return isLocale(locale) ? locale : 'uz';
}

/** Where to go after signing in: a safe `next`, or the archive in the current language. */
function destination(next: unknown, locale: Locale): string {
  return safeNextPath(next, getPathname({ href: '/dashboard', locale }));
}

/** The confirm route with `next`, used for every link Supabase sends or redirects to. */
function confirmRedirect(next: string): string {
  const url = new URL(CONFIRM_ROUTE, getPublicEnv().NEXT_PUBLIC_APP_URL);
  url.searchParams.set('next', next);
  return url.toString();
}

// ── Sign in (password, or an emailed link when the password is empty) ─────

export async function signInAction(input: unknown, next?: unknown): Promise<AuthActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!isSupabaseConfigured()) return fail('unavailable');

  const { email, password } = parsed.data;
  const locale = await currentLocale();
  const target = destination(next, locale);

  if (!(await checkRateLimit(RATE_LIMITS.signInPerIp, await clientIp())))
    return fail('rateLimited');
  const supabase = await createSupabaseServerClient();

  if (password.length === 0) {
    if (!(await checkRateLimit(RATE_LIMITS.emailLinkPerAddress, email))) return fail('rateLimited');
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: confirmRedirect(target) },
    });
    if (error) {
      const mapped = mapAuthError(error);
      // Unknown addresses fail with a 4xx; answering "sent" anyway keeps
      // accounts private. Real outages are still reported.
      if (
        mapped.status === 'error' &&
        ['rateLimited', 'emailUnavailable', 'unavailable'].includes(mapped.code)
      ) {
        return mapped;
      }
    }
    return { status: 'sent', kind: 'magicLink', email };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return mapAuthError(error);
  // Two-step sign-in: the password opened a first-step session only.
  if (data.user?.factors?.some((f) => f.status === 'verified')) {
    return nextRedirect(
      getPathname({ href: { pathname: '/login/verify', query: { next: target } }, locale }),
    );
  }
  return nextRedirect(target);
}

// ── Create an account ───────────────────────────────────────────────────────

export async function registerAction(
  input: unknown,
  context: { timezone?: unknown; next?: unknown } = {},
): Promise<AuthActionResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!isSupabaseConfigured()) return fail('unavailable');

  const { name, email, password } = parsed.data;
  const locale = await currentLocale();
  const target = destination(context.next, locale);

  if (!(await checkRateLimit(RATE_LIMITS.registerPerIp, await clientIp())))
    return fail('rateLimited');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: confirmRedirect(target),
      // Read by the database trigger that creates the profile (and validated there).
      data: { display_name: name, locale, timezone: timezoneSchema.parse(context.timezone) },
    },
  });
  if (error) return mapAuthError(error);

  // Email confirmation off: signed in already.
  if (data.session) return nextRedirect(target);
  // Confirmation on (recommended): the same answer whether or not the address
  // already had an account — Supabase does not reveal it either.
  return { status: 'sent', kind: 'verify', email };
}

// ── Forgot / reset password ─────────────────────────────────────────────────

export async function requestPasswordResetAction(input: unknown): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!isSupabaseConfigured()) return fail('unavailable');

  const { email } = parsed.data;
  const locale = await currentLocale();
  if (!(await checkRateLimit(RATE_LIMITS.resetPerIp, await clientIp()))) return fail('rateLimited');
  if (!(await checkRateLimit(RATE_LIMITS.emailLinkPerAddress, email))) return fail('rateLimited');

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: confirmRedirect(getPathname({ href: '/reset-password', locale })),
  });
  if (error) {
    const mapped = mapAuthError(error);
    if (
      mapped.status === 'error' &&
      ['rateLimited', 'emailUnavailable', 'unavailable'].includes(mapped.code)
    ) {
      return mapped;
    }
  }
  return { status: 'sent', kind: 'reset', email };
}

/** Sets a new password for the session opened by a reset link. */
export async function updatePasswordAction(input: unknown): Promise<AuthActionResult> {
  const parsed = updatePasswordSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!isSupabaseConfigured()) return fail('unavailable');

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return fail('sessionExpired');

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return mapAuthError(error);
  return nextRedirect(getPathname({ href: '/dashboard', locale: await currentLocale() }));
}

// ── Social sign-in ──────────────────────────────────────────────────────────

export async function signInWithOAuthAction(
  provider: unknown,
  next?: unknown,
): Promise<AuthActionResult> {
  const enabled = getEnabledOAuthProviders();
  if (!isSupabaseConfigured() || !enabled.includes(provider as OAuthProvider))
    return fail('unavailable');

  const locale = await currentLocale();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: provider as OAuthProvider,
    options: { redirectTo: confirmRedirect(destination(next, locale)) },
  });
  if (error || !data.url) return fail('unavailable');
  return nextRedirect(data.url);
}

// ── Sign out ────────────────────────────────────────────────────────────────

export async function signOutAction(): Promise<void> {
  const locale = await currentLocale();
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect({ href: '/', locale });
}
