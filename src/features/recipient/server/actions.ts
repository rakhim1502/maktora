'use server';

import { cookies } from 'next/headers';
import { z } from 'zod';
import { getPublicEnv } from '@/lib/env';
import { renderLetterEmail } from '@/lib/email/letter-emails';
import { MEDIA_BUCKET } from '@/features/letters/server/queries';
import { verifyLockAnswer, verifyLockPassword } from '@/features/letters/server/secrets';
import { AFTER_FIRST_OPEN_GRACE_MS } from '@/features/letters/schedule';
import { HINT_AFTER_ATTEMPTS, LOCK_PASSWORD_MAX } from '@/features/letters/lock';
import { sendEmail } from '@/features/notifications/server/send-email';
import { checkRateLimit, clientIp, RATE_LIMITS } from '@/features/security/server/rate-limit';
import {
  REACTION_MESSAGE_MAX,
  REACTIONS,
  RECIPIENT_EVENTS,
  STAGE_SECONDS_MAX,
  TIMED_STAGES,
  type RecipientEventType,
  type RecipientEventValue,
  type ReactionKey,
} from '../model';
import { fingerprintOf, gate, isOwner, senderProfile, type Gate } from './load';
import {
  ATTEMPTS_TTL_SECONDS,
  cookieNames,
  readAttempts,
  signAttempts,
  signUnlock,
  UNLOCK_TTL_SECONDS,
} from './unlock-cookie';

/**
 * What the recipient's browser may ask of a letter. Every action takes the
 * link's token (in the request body, never a URL) and re-applies the access
 * rules: a revoked, expired, not-yet-due or still-locked letter gives nothing.
 * Answers never reveal why something failed beyond what the page already shows.
 */

type Failure = { ok: false; code: 'gone' | 'rateLimited' | 'unavailable' | 'invalid' };

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
});

async function openGate(token: unknown): Promise<Gate | Failure> {
  if (typeof token !== 'string') return { ok: false, code: 'gone' };
  const result = await gate(token, new Date());
  if ('failure' in result) {
    return { ok: false, code: result.failure === 'unavailable' ? 'unavailable' : 'gone' };
  }
  if (result.decision.state !== 'open') return { ok: false, code: 'gone' };
  return result;
}

// ── Unlock (C1) ──────────────────────────────────────────────────────────────

export type UnlockResult =
  { ok: true } | { ok: false; code: 'wrong'; attemptsLeft: number; hint: string | null } | Failure;

export async function unlockLetterAction(token: unknown, attempt: unknown): Promise<UnlockResult> {
  if (typeof token !== 'string') return { ok: false, code: 'gone' };
  const parsed = z.string().trim().min(1).max(LOCK_PASSWORD_MAX).safeParse(attempt);
  if (!parsed.success) return { ok: false, code: 'invalid' };

  const now = new Date();
  const result = await gate(token, now);
  if ('failure' in result) {
    return { ok: false, code: result.failure === 'unavailable' ? 'unavailable' : 'gone' };
  }
  const { admin, letter, decision, secret } = result;
  if (decision.state === 'open') return { ok: true };
  if (decision.state !== 'locked' || !secret) return { ok: false, code: 'gone' };

  const [perLetter, perIp] = await Promise.all([
    checkRateLimit(RATE_LIMITS.unlockPerLetter, letter.id),
    checkRateLimit(RATE_LIMITS.unlockPerIp, await clientIp()),
  ]);
  if (!perLetter || !perIp) return { ok: false, code: 'rateLimited' };

  let correct = false;
  if (letter.lock_type === 'password') {
    correct = letter.password_hash
      ? await verifyLockPassword(letter.password_hash, parsed.data)
      : false;
  } else {
    const { data, error } = await admin
      .from('letter_lock_answers')
      .select('answer_hash')
      .eq('letter_id', letter.id);
    if (error) return { ok: false, code: 'unavailable' };
    correct = await verifyLockAnswer(
      data.map((a) => a.answer_hash),
      parsed.data,
    );
  }

  const jar = await cookies();
  const names = cookieNames(secret, letter.id);
  if (correct) {
    jar.set(
      names.unlocked,
      signUnlock(secret, letter.id, fingerprintOf(letter), now),
      cookieOptions(UNLOCK_TTL_SECONDS),
    );
    jar.delete(names.attempts);
    return { ok: true };
  }

  const attempts = readAttempts(secret, jar.get(names.attempts)?.value, letter.id) + 1;
  jar.set(
    names.attempts,
    signAttempts(secret, letter.id, attempts),
    cookieOptions(ATTEMPTS_TTL_SECONDS),
  );
  return {
    ok: false,
    code: 'wrong',
    attemptsLeft: Math.max(0, HINT_AFTER_ATTEMPTS - attempts),
    hint:
      letter.lock_type === 'question' && attempts >= HINT_AFTER_ATTEMPTS ? letter.lock_hint : null,
  };
}

// ── Opening ──────────────────────────────────────────────────────────────────

/**
 * Called once per visit, when the letter's words are first shown (the seal is
 * broken, or "Read without ceremony"). The first opening ever freezes the
 * letter (database trigger), starts an "after first open" expiry, and tells
 * the sender if they asked to know. The sender's own visits record nothing.
 */
export async function openLetterAction(
  token: unknown,
): Promise<{ ok: true; viewId: string | null } | Failure> {
  const result = await openGate(token);
  if (!('admin' in result)) return result;
  const { admin, letter } = result;
  if (await isOwner(letter.owner_id)) return { ok: true, viewId: null };
  if (!(await checkRateLimit(RATE_LIMITS.openPerLetter, letter.id))) {
    return { ok: false, code: 'rateLimited' };
  }

  const now = new Date();
  const profile = await senderProfile(admin, letter.owner_id);

  if (!letter.first_opened_at) {
    let expiresAt = letter.expires_at;
    if (letter.expiry_policy === 'after_first_open') {
      const grace = now.getTime() + AFTER_FIRST_OPEN_GRACE_MS;
      const existing = letter.expires_at ? new Date(letter.expires_at).getTime() : Infinity;
      expiresAt = new Date(Math.min(existing, grace)).toISOString();
    }
    const first = await admin
      .from('letters')
      .update({ first_opened_at: now.toISOString(), expires_at: expiresAt })
      .eq('id', letter.id)
      .is('first_opened_at', null)
      .select('id')
      .maybeSingle();
    // The sender hears about it only if they asked for this letter, keep
    // "Xat ochilganda" on (D7) and have not turned off knowing (D8).
    if (
      first.data &&
      letter.notify_on_open &&
      (profile?.notify_on_open ?? true) &&
      profile?.analytics_level !== 'off'
    ) {
      await notifySender(
        admin,
        letter.owner_id,
        profile?.locale,
        (locale, dashboardUrl) =>
          renderLetterEmail({
            kind: 'opened',
            locale,
            senderName: profile?.display_name ?? null,
            recipientName: letter.recipient_name ?? '',
            dashboardUrl,
          }),
        'letter.opened',
      );
    }
  }

  // D8: with analytics off, nothing about the visit is kept.
  if (profile?.analytics_level === 'off') return { ok: true, viewId: null };
  const view = await admin
    .from('letter_views')
    .insert({ letter_id: letter.id, opened_at: now.toISOString() })
    .select('id')
    .single();
  return { ok: true, viewId: view.data?.id ?? null };
}

const eventSchema = z
  .object({
    viewId: z.uuid(),
    type: z.enum(RECIPIENT_EVENTS),
    value: z
      .object({
        index: z.number().int().min(0).max(100).optional(),
        stage: z.enum(TIMED_STAGES).optional(),
        seconds: z.number().int().min(1).max(STAGE_SECONDS_MAX).optional(),
      })
      .strict()
      .default({}),
  })
  // Time on a moment comes with both its moment and its seconds, and only then.
  .refine((e) =>
    e.type === 'stage_time'
      ? e.value.stage !== undefined && e.value.seconds !== undefined
      : e.value.stage === undefined && e.value.seconds === undefined,
  );

/** What the recipient did inside the letter (D6), when the sender keeps full analytics. */
export async function recordEventAction(
  token: unknown,
  input: { viewId: string; type: RecipientEventType; value?: RecipientEventValue },
): Promise<{ ok: boolean }> {
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  const result = await openGate(token);
  if (!('admin' in result)) return { ok: false };
  const { admin, letter } = result;
  if (!(await checkRateLimit(RATE_LIMITS.eventsPerLetter, letter.id))) return { ok: false };

  const profile = await senderProfile(admin, letter.owner_id);
  if (profile?.analytics_level !== 'full') return { ok: true };
  const view = await admin
    .from('letter_views')
    .select('id')
    .eq('id', parsed.data.viewId)
    .eq('letter_id', letter.id)
    .maybeSingle();
  if (!view.data) return { ok: false };
  const { error } = await admin.from('letter_events').insert({
    letter_id: letter.id,
    view_id: parsed.data.viewId,
    type: parsed.data.type,
    value: parsed.data.value,
  });
  return { ok: !error };
}

// ── Reaction (C10) ───────────────────────────────────────────────────────────

const reactionSchema = z
  .object({
    reaction: z.enum(REACTIONS),
    message: z
      .string()
      .max(REACTION_MESSAGE_MAX * 2)
      .transform((v) => v.trim().slice(0, REACTION_MESSAGE_MAX) || null),
  })
  .strict();

export async function sendReactionAction(
  token: unknown,
  input: { reaction: ReactionKey; message: string },
): Promise<{ ok: true } | Failure | { ok: false; code: 'owner' }> {
  const parsed = reactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: 'invalid' };
  const result = await openGate(token);
  if (!('admin' in result)) return result;
  const { admin, letter } = result;
  if (await isOwner(letter.owner_id)) return { ok: false, code: 'owner' };
  if (!(await checkRateLimit(RATE_LIMITS.reactionPerLetter, letter.id))) {
    return { ok: false, code: 'rateLimited' };
  }

  const { error } = await admin.from('letter_reactions').insert({
    letter_id: letter.id,
    reaction_type: parsed.data.reaction,
    message: parsed.data.message,
  });
  if (error) return { ok: false, code: 'unavailable' };

  const profile = await senderProfile(admin, letter.owner_id);
  if (profile?.notify_on_reaction ?? true) {
    await notifySender(
      admin,
      letter.owner_id,
      profile?.locale,
      (locale, dashboardUrl) =>
        renderLetterEmail({
          kind: 'reaction',
          locale,
          senderName: profile?.display_name ?? null,
          recipientName: letter.recipient_name ?? '',
          reaction: parsed.data.reaction,
          wroteMessage: parsed.data.message !== null,
          dashboardUrl,
        }),
      'letter.reaction',
    );
  }
  return { ok: true };
}

// ── Media ────────────────────────────────────────────────────────────────────

/** Signed links stay valid this long; the page asks again if one has lapsed. */
const MEDIA_URL_SECONDS = 30 * 60;

/**
 * Short-lived links to the letter's photos, voice note and film, asked for
 * when the recipient reaches them rather than with the page.
 */
export async function recipientMediaAction(
  token: unknown,
): Promise<{ ok: true; urls: Record<string, string> } | Failure> {
  const result = await openGate(token);
  if (!('admin' in result)) return result;
  const { admin, letter } = result;
  if (!(await checkRateLimit(RATE_LIMITS.mediaPerLetter, letter.id))) {
    return { ok: false, code: 'rateLimited' };
  }
  const { data, error } = await admin
    .from('letter_media')
    .select('id, storage_path')
    .eq('letter_id', letter.id)
    .eq('status', 'ready');
  if (error) return { ok: false, code: 'unavailable' };
  if (data.length === 0) return { ok: true, urls: {} };

  const signed = await admin.storage.from(MEDIA_BUCKET).createSignedUrls(
    data.map((m) => m.storage_path),
    MEDIA_URL_SECONDS,
  );
  if (signed.error) return { ok: false, code: 'unavailable' };
  const urls: Record<string, string> = {};
  data.forEach((m, i) => {
    const url = signed.data[i]?.signedUrl;
    if (url) urls[m.id] = url;
  });
  return { ok: true, urls };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

async function notifySender(
  admin: Gate['admin'],
  ownerId: string,
  profileLocale: string | undefined,
  render: (
    locale: 'uz' | 'en',
    dashboardUrl: string,
  ) => { subject: string; html: string; text: string },
  kind: string,
): Promise<void> {
  try {
    const owner = await admin.auth.admin.getUserById(ownerId);
    const to = owner.data.user?.email;
    if (!to) return;
    const locale = profileLocale === 'en' ? 'en' : 'uz';
    const dashboardUrl = `${getPublicEnv().NEXT_PUBLIC_APP_URL}${locale === 'en' ? '/en' : ''}/dashboard`;
    await sendEmail({ to, ...render(locale, dashboardUrl), kind });
  } catch {
    // Best effort: the opening or reply is recorded whether or not the email goes out.
  }
}
