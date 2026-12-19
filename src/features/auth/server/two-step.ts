'use server';

import { isAuthApiError } from '@supabase/supabase-js';
import { getLocale } from 'next-intl/server';
import { redirect as nextRedirect } from 'next/navigation';
import { z } from 'zod';
import { getPathname } from '@/i18n/navigation';
import { isLocale } from '@/i18n/routing';
import { getAuthState, getCurrentUser } from '@/lib/auth/session';
import { isSupabaseConfigured } from '@/lib/env';
import { safeNextPath } from '@/lib/security/redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';

/**
 * Two-step sign-in (D8 "Ikki bosqichli kirish") with an authenticator app
 * (TOTP, Supabase Auth MFA). The second step upgrades the session to "aal2";
 * the database refuses a one-step session for an account that has turned it
 * on (see migration 20261219100000), so these screens are not the only guard.
 */

export type TwoStepErrorCode =
  'invalidCode' | 'rateLimited' | 'sessionExpired' | 'unavailable' | 'generic';

export type TwoStepResult<T extends object = object> =
  ({ ok: true } & T) | { ok: false; code: TwoStepErrorCode };

const codeSchema = z
  .string()
  .transform((v) => v.replace(/\s+/gu, ''))
  .pipe(z.string().regex(/^\d{6}$/u));

const fail = (code: TwoStepErrorCode) => ({ ok: false as const, code });

function mapError(error: unknown): { ok: false; code: TwoStepErrorCode } {
  if (isAuthApiError(error)) {
    if (error.status === 429) return fail('rateLimited');
    if (error.status === 422 || error.status === 400) return fail('invalidCode');
    if (error.status === 401 || error.status === 403) return fail('sessionExpired');
  }
  return fail('generic');
}

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function verifiedTotp(supabase: Supabase) {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  return data.totp.filter((f) => f.status === 'verified');
}

// ── Sign-in, second step ─────────────────────────────────────────────────────

/** The code from the authenticator app, after the password. Redirects on success. */
export async function verifySecondStepAction(code: unknown, next: unknown): Promise<TwoStepResult> {
  if (!isSupabaseConfigured()) return fail('unavailable');
  const parsed = codeSchema.safeParse(code);
  if (!parsed.success) return fail('invalidCode');
  const state = await getAuthState();
  if (!state) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.mfaVerifyPerUser, state.user.id)))
    return fail('rateLimited');

  const locale = await getLocale();
  const target = safeNextPath(
    next,
    getPathname({ href: '/dashboard', locale: isLocale(locale) ? locale : 'uz' }),
  );

  const supabase = await createSupabaseServerClient();
  let factorId: string | undefined;
  try {
    factorId = (await verifiedTotp(supabase))[0]?.id;
  } catch (error) {
    return mapError(error);
  }
  if (factorId) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: parsed.data });
    if (error) return mapError(error);
  } else if (state.needsSecondStep) {
    return fail('generic');
  }
  return nextRedirect(target);
}

// ── Settings (D8) ────────────────────────────────────────────────────────────

/**
 * Starts turning two-step sign-in on: a new authenticator secret, shown once
 * as a QR code and as text. Unfinished earlier attempts are cleared first.
 */
export async function startTwoStepAction(): Promise<
  TwoStepResult<{ factorId: string; uri: string; secret: string }>
> {
  if (!isSupabaseConfigured()) return fail('unavailable');
  const user = await getCurrentUser();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.mfaVerifyPerUser, user.id))) return fail('rateLimited');

  const supabase = await createSupabaseServerClient();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return mapError(listError);
  if (factors.totp.some((f) => f.status === 'verified')) return fail('generic');
  for (const stale of factors.all.filter((f) => f.status === 'unverified')) {
    await supabase.auth.mfa.unenroll({ factorId: stale.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'Maktora',
    friendlyName: `Maktora ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) return mapError(error);
  return { ok: true, factorId: data.id, uri: data.totp.uri, secret: data.totp.secret };
}

/** Finishes turning it on with the first code from the app. */
export async function confirmTwoStepAction(
  factorId: unknown,
  code: unknown,
): Promise<TwoStepResult> {
  if (!isSupabaseConfigured()) return fail('unavailable');
  const id = z.uuid().safeParse(factorId);
  const parsed = codeSchema.safeParse(code);
  if (!id.success || !parsed.success) return fail('invalidCode');
  const user = await getCurrentUser();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.mfaVerifyPerUser, user.id))) return fail('rateLimited');

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: id.data,
    code: parsed.data,
  });
  return error ? mapError(error) : { ok: true };
}

/** Turns it off. Asks for a current code, so a session left open cannot do it alone. */
export async function disableTwoStepAction(code: unknown): Promise<TwoStepResult> {
  if (!isSupabaseConfigured()) return fail('unavailable');
  const parsed = codeSchema.safeParse(code);
  if (!parsed.success) return fail('invalidCode');
  const user = await getCurrentUser();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.mfaVerifyPerUser, user.id))) return fail('rateLimited');

  const supabase = await createSupabaseServerClient();
  try {
    const factors = await verifiedTotp(supabase);
    if (factors.length === 0) return { ok: true };
    const verified = await supabase.auth.mfa.challengeAndVerify({
      factorId: factors[0]!.id,
      code: parsed.data,
    });
    if (verified.error) return mapError(verified.error);
    for (const factor of factors) {
      const removed = await supabase.auth.mfa.unenroll({ factorId: factor.id });
      if (removed.error) return mapError(removed.error);
    }
  } catch (error) {
    return mapError(error);
  }
  return { ok: true };
}
