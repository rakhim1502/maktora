import 'server-only';

import { cookies } from 'next/headers';
import { analyticsLevelOf } from '@/features/profiles/settings';
import { getUnlockCookieSecret, isSupabaseConfigured } from '@/lib/env';
import { getCurrentUser } from '@/lib/auth/session';
import { hashTokenForQuery, isWellFormedToken } from '@/lib/security/tokens';
import { createAdminClient } from '@/lib/supabase/admin';
import { safeTimeZone } from '@/lib/utils/time';
import { parseLetterDoc, plainText, readingMinutes, wordCount } from '@/features/letters/document';
import { HINT_AFTER_ATTEMPTS } from '@/features/letters/lock';
import type { SurpriseKindInput } from '@/features/letters/schemas';
import { parseThemeOverrides, resolveTheme } from '@/features/letters/theme';
import { cityForZone, zoneFallbackName } from '@/features/letters/zones';
import { decideAccess, surpriseIsDue, type AccessDecision } from '../access';
import type {
  RecipientCover,
  RecipientLetter,
  RecipientMedia,
  RecipientSurprise,
  RecipientView,
} from '../model';
import { cookieNames, lockFingerprint, readAttempts, verifyUnlock } from './unlock-cookie';

/**
 * The recipient's side of a letter, found by its link. Runs with the service
 * role (recipients have no session), so every rule is applied here, in code,
 * before anything is returned: see access.ts.
 */

type Admin = ReturnType<typeof createAdminClient>;

const LETTER_FIELDS =
  'id, owner_id, status, recipient_name, sender_display_name, signature, font_style, ' +
  'theme_overrides, lock_type, password_hash, lock_question, lock_hint, scheduled_at, ' +
  'reveal_timezone, expires_at, expiry_policy, published_at, first_opened_at, notify_on_open, ' +
  'templates(slug)';

export interface StoredLetter {
  id: string;
  owner_id: string;
  status: 'draft' | 'published' | 'revoked';
  recipient_name: string | null;
  sender_display_name: string | null;
  signature: string | null;
  font_style: string;
  theme_overrides: unknown;
  lock_type: 'none' | 'password' | 'question';
  password_hash: string | null;
  lock_question: string | null;
  lock_hint: string | null;
  scheduled_at: string | null;
  reveal_timezone: string | null;
  expires_at: string | null;
  expiry_policy: string;
  published_at: string | null;
  first_opened_at: string | null;
  notify_on_open: boolean;
  templates: { slug: string } | null;
}

export interface SenderProfile {
  display_name: string | null;
  timezone: string;
  locale: string;
  analytics_level: string;
  notify_on_open: boolean;
  notify_on_reaction: boolean;
  signature_style: string;
}

/** A letter's gate, as every recipient action re-checks it. */
export interface Gate {
  admin: Admin;
  letter: StoredLetter;
  decision: AccessDecision;
  /** Null when the letter has no lock. */
  secret: string | null;
}

export type GateResult = Gate | { failure: 'notFound' | 'revoked' | 'unavailable' };

function adminOrNull(): Admin | null {
  if (!isSupabaseConfigured()) return null;
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

export async function findLetter(admin: Admin, token: string): Promise<StoredLetter | null> {
  const { data, error } = await admin
    .from('letters')
    .select(LETTER_FIELDS)
    .eq('public_token_hash', hashTokenForQuery(token))
    .maybeSingle<StoredLetter>();
  if (error) throw new Error('Could not load the letter.');
  return data;
}

/**
 * Whether this link once worked and was closed: revoked, replaced by a new
 * link, or its letter or account deleted. Only the link's hash is kept
 * (`retired_links`). A failed lookup answers "no": the reader then sees the
 * ordinary not-found page, never anything about a letter.
 */
export async function isRetiredLink(admin: Admin, token: string): Promise<boolean> {
  const { data, error } = await admin
    .from('retired_links')
    .select('retired_at')
    .eq('token_hash', hashTokenForQuery(token))
    .maybeSingle();
  return !error && data !== null;
}

/**
 * Finds the letter and decides access. A locked letter counts as unlocked only
 * with a valid unlock cookie for its current lock; without the cookie secret a
 * locked letter cannot be opened at all ("unavailable").
 */
export async function gate(token: string, now: Date): Promise<GateResult> {
  if (!isWellFormedToken(token)) return { failure: 'notFound' };
  const admin = adminOrNull();
  if (!admin) return { failure: 'unavailable' };
  let letter: StoredLetter | null;
  try {
    letter = await findLetter(admin, token);
  } catch {
    return { failure: 'unavailable' };
  }
  if (!letter) return { failure: (await isRetiredLink(admin, token)) ? 'revoked' : 'notFound' };

  let unlocked = letter.lock_type === 'none';
  let secret: string | null = null;
  if (letter.lock_type !== 'none') {
    secret = getUnlockCookieSecret();
    if (secret) {
      const jar = await cookies();
      const names = cookieNames(secret, letter.id);
      unlocked = verifyUnlock(
        secret,
        jar.get(names.unlocked)?.value,
        letter.id,
        fingerprintOf(letter),
        now,
      );
    }
  }

  const decision = decideAccess(
    {
      status: letter.status,
      expiresAt: letter.expires_at ? new Date(letter.expires_at) : null,
      scheduledAt: letter.scheduled_at ? new Date(letter.scheduled_at) : null,
      lockType: letter.lock_type,
    },
    { now, unlocked },
  );
  if (decision.state === 'locked' && !secret) return { failure: 'unavailable' };
  return { admin, letter, decision, secret };
}

export function fingerprintOf(letter: StoredLetter): string {
  return lockFingerprint({
    type: letter.lock_type,
    passwordHash: letter.password_hash,
    question: letter.lock_question,
  });
}

export async function senderProfile(admin: Admin, ownerId: string): Promise<SenderProfile | null> {
  const { data } = await admin
    .from('profiles')
    .select(
      'display_name, timezone, locale, analytics_level, notify_on_open, notify_on_reaction, signature_style',
    )
    .eq('id', ownerId)
    .maybeSingle();
  return data;
}

function coverOf(letter: StoredLetter, profile: SenderProfile | null): RecipientCover {
  const recipientName = letter.recipient_name?.trim() ?? '';
  return {
    recipientName,
    senderName: letter.sender_display_name?.trim() || profile?.display_name?.trim() || '',
    theme: resolveTheme(
      letter.templates?.slug,
      parseThemeOverrides(letter.theme_overrides),
      recipientName,
    ),
  };
}

/** Everything /letter/[token] needs, decided on the server. */
export async function loadRecipientView(token: string, now = new Date()): Promise<RecipientView> {
  const result = await gate(token, now);
  if ('failure' in result) return { state: result.failure };
  const { admin, letter, decision, secret } = result;

  if (
    decision.state === 'notFound' ||
    decision.state === 'revoked' ||
    decision.state === 'expired'
  ) {
    return { state: decision.state };
  }

  const profile = await senderProfile(admin, letter.owner_id);
  const cover = coverOf(letter, profile);

  if (decision.state === 'notYet') {
    return {
      state: 'notYet',
      cover,
      opensAt: decision.opensAt.toISOString(),
      timeZone: safeTimeZone(letter.reveal_timezone ?? profile?.timezone),
    };
  }

  if (decision.state === 'locked') {
    if (letter.lock_type === 'password')
      return { state: 'locked', cover, lock: { type: 'password' } };
    const jar = await cookies();
    const attempts = secret
      ? readAttempts(secret, jar.get(cookieNames(secret, letter.id).attempts)?.value, letter.id)
      : 0;
    return {
      state: 'locked',
      cover,
      lock: {
        type: 'question',
        question: letter.lock_question ?? '',
        hint: attempts >= HINT_AFTER_ATTEMPTS ? letter.lock_hint : null,
        attemptsLeft: Math.max(0, HINT_AFTER_ATTEMPTS - attempts),
      },
    };
  }

  try {
    const content = await loadContent(admin, letter, profile, cover, now);
    return { state: 'open', letter: content, isOwner: await isOwner(letter.owner_id) };
  } catch {
    return { state: 'unavailable' };
  }
}

/** Is the visitor the sender, signed in? Their visits are never recorded as openings. */
export async function isOwner(ownerId: string): Promise<boolean> {
  try {
    const user = await getCurrentUser();
    return user?.id === ownerId;
  } catch {
    return false;
  }
}

async function loadContent(
  admin: Admin,
  letter: StoredLetter,
  profile: SenderProfile | null,
  cover: RecipientCover,
  now: Date,
): Promise<RecipientLetter> {
  const [chapters, media, surprise] = await Promise.all([
    admin
      .from('letter_chapters')
      .select('content, sort_order')
      .eq('letter_id', letter.id)
      .order('sort_order'),
    admin
      .from('letter_media')
      .select('id, media_type, caption, transcript, width, height, duration_seconds, sort_order')
      .eq('letter_id', letter.id)
      .eq('status', 'ready')
      .order('sort_order'),
    admin
      .from('letter_surprises')
      .select('kind, content, reveal, reveal_at, countdown_to, confirm_first')
      .eq('letter_id', letter.id)
      .maybeSingle(),
  ]);
  if (chapters.error || media.error || surprise.error) {
    throw new Error('Could not load the letter.');
  }

  const pages = chapters.data
    .map((c) => parseLetterDoc(c.content))
    .filter((doc) => doc.content.length > 0);
  const words = pages.reduce((sum, doc) => sum + wordCount(plainText(doc)), 0);
  const timeZone = safeTimeZone(profile?.timezone);

  return {
    ...cover,
    fontStyle: letter.font_style === 'sans' ? 'sans' : 'serif',
    pages,
    signature: letter.signature?.trim() || null,
    placeId: cityForZone(timeZone),
    placeFallback: zoneFallbackName(timeZone),
    sealedAt: letter.published_at ?? now.toISOString(),
    firstOpenedAt: letter.first_opened_at,
    timeZone,
    media: media.data.map((m): RecipientMedia => ({
      id: m.id,
      type: m.media_type,
      caption: m.caption,
      transcript: m.transcript,
      width: m.width,
      height: m.height,
      durationSeconds: m.duration_seconds,
    })),
    surprise: surprise.data ? toRecipientSurprise(surprise.data, now) : null,
    words,
    minutes: readingMinutes(words),
    signatureStyle: profile?.signature_style === 'serif' ? 'serif' : 'script',
    senderSees: analyticsLevelOf(profile?.analytics_level),
  };
}

function toRecipientSurprise(
  row: {
    kind: SurpriseKindInput;
    content: string;
    reveal: 'after_letter' | 'after_photos' | 'at_time';
    reveal_at: string | null;
    countdown_to: string | null;
    confirm_first: boolean;
  },
  now: Date,
): RecipientSurprise | null {
  const content = row.content.trim();
  if (!content && row.kind !== 'countdown') return null;
  const base = {
    kind: row.kind,
    confirmFirst: row.confirm_first,
    reveal: row.reveal,
    countdownTo: row.countdown_to,
  };
  const revealAt = row.reveal_at ? new Date(row.reveal_at) : null;
  if (!surpriseIsDue({ reveal: row.reveal, revealAt }, now) && revealAt) {
    return { ...base, due: false, revealAt: revealAt.toISOString() };
  }
  return { ...base, due: true, content };
}
