import 'server-only';

import { headers } from 'next/headers';
import { getSupabaseAdminEnv } from '@/lib/env';
import { pseudonymize } from '@/lib/security/hash';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Fixed-window rate limits stored in Postgres (`public.rate_limit_hit`), so no
 * extra service is needed and limits hold across serverless instances.
 *
 * Keys are HMAC pseudonyms of "rule + identifier": no raw IP address or email
 * is ever written to the database.
 */

export interface RateLimitRule {
  /** Stable name, part of the key. */
  name: string;
  limit: number;
  windowSeconds: number;
  /**
   * What to do if the limiter itself cannot run (service key missing, database
   * error). Auth endpoints `allow`, because Supabase Auth applies its own
   * limits behind them; endpoints with no other protection must `deny`.
   */
  whenUnavailable: 'allow' | 'deny';
}

export const RATE_LIMITS = {
  signInPerIp: { name: 'sign-in:ip', limit: 10, windowSeconds: 600, whenUnavailable: 'allow' },
  emailLinkPerAddress: {
    name: 'email-link:address',
    limit: 3,
    windowSeconds: 3600,
    whenUnavailable: 'allow',
  },
  registerPerIp: { name: 'register:ip', limit: 5, windowSeconds: 3600, whenUnavailable: 'allow' },
  resetPerIp: { name: 'reset:ip', limit: 5, windowSeconds: 3600, whenUnavailable: 'allow' },
  // Studio (per account). Drafts are cheap but each holds storage; lock saves
  // run Argon2 (CPU and memory); uploads and sealing touch storage and email.
  draftCreatePerUser: {
    name: 'draft:user',
    limit: 30,
    windowSeconds: 3600,
    whenUnavailable: 'allow',
  },
  lockSavePerUser: {
    name: 'lock-save:user',
    limit: 20,
    windowSeconds: 600,
    whenUnavailable: 'deny',
  },
  uploadPerUser: { name: 'upload:user', limit: 120, windowSeconds: 3600, whenUnavailable: 'deny' },
  publishPerUser: { name: 'publish:user', limit: 20, windowSeconds: 3600, whenUnavailable: 'deny' },
  // Recipient pages (no account). Unlock attempts are limited per letter, so
  // a lock cannot be brute-forced from many addresses, and per address.
  unlockPerLetter: {
    name: 'unlock:letter',
    limit: 10,
    windowSeconds: 900,
    whenUnavailable: 'deny',
  },
  unlockPerIp: { name: 'unlock:ip', limit: 30, windowSeconds: 900, whenUnavailable: 'deny' },
  openPerLetter: { name: 'open:letter', limit: 60, windowSeconds: 3600, whenUnavailable: 'deny' },
  eventsPerLetter: {
    name: 'events:letter',
    limit: 400,
    windowSeconds: 3600,
    whenUnavailable: 'deny',
  },
  reactionPerLetter: {
    name: 'reaction:letter',
    limit: 5,
    windowSeconds: 3600,
    whenUnavailable: 'deny',
  },
  mediaPerLetter: {
    name: 'media:letter',
    limit: 120,
    windowSeconds: 3600,
    whenUnavailable: 'deny',
  },
  // Dashboard (per account). Link changes and copies decrypt or create
  // secrets; exports read everything; account changes send email.
  linkPerUser: { name: 'link:user', limit: 60, windowSeconds: 3600, whenUnavailable: 'deny' },
  exportPerUser: { name: 'export:user', limit: 5, windowSeconds: 3600, whenUnavailable: 'deny' },
  emailChangePerUser: {
    name: 'email-change:user',
    limit: 3,
    windowSeconds: 3600,
    whenUnavailable: 'deny',
  },
  accountDeletePerUser: {
    name: 'account-delete:user',
    limit: 5,
    windowSeconds: 3600,
    whenUnavailable: 'deny',
  },
  mfaVerifyPerUser: {
    name: 'mfa-verify:user',
    limit: 10,
    windowSeconds: 600,
    whenUnavailable: 'deny',
  },
  // The admin panel's changes, per admin.
  adminPerUser: { name: 'admin:user', limit: 120, windowSeconds: 3600, whenUnavailable: 'deny' },
  // Telegram sign-in: requests per address (each one opens a chat with the
  // bot); test messages go through the bot.
  telegramPerIp: { name: 'telegram:ip', limit: 20, windowSeconds: 600, whenUnavailable: 'allow' },
  // Mini App launches per address (mobile networks share addresses widely).
  telegramMiniAppPerIp: {
    name: 'telegram-miniapp:ip',
    limit: 60,
    windowSeconds: 600,
    whenUnavailable: 'allow',
  },
  // One phone number: 5 sign-in requests an hour.
  telegramPerPhone: {
    name: 'telegram:phone',
    limit: 5,
    windowSeconds: 3600,
    whenUnavailable: 'allow',
  },
  // Codes typed, per address (each request also stops after 5 wrong codes).
  telegramCodePerIp: {
    name: 'telegram-code:ip',
    limit: 30,
    windowSeconds: 600,
    whenUnavailable: 'deny',
  },
  telegramTestPerUser: {
    name: 'telegram-test:user',
    limit: 5,
    windowSeconds: 600,
    whenUnavailable: 'deny',
  },
} as const satisfies Record<string, RateLimitRule>;

/** Returns true when the request may proceed. */
export async function checkRateLimit(rule: RateLimitRule, identifier: string): Promise<boolean> {
  let secret: string;
  try {
    secret = getSupabaseAdminEnv().SUPABASE_SERVICE_ROLE_KEY;
  } catch {
    console.error(`[rate-limit] ${rule.name}: service key not configured`);
    return rule.whenUnavailable === 'allow';
  }

  const key = pseudonymize(secret, `rate-limit:${rule.name}`, identifier.trim().toLowerCase());
  const { data, error } = await createAdminClient().rpc('rate_limit_hit', {
    p_key: key,
    p_limit: rule.limit,
    p_window_seconds: rule.windowSeconds,
  });
  if (error) {
    console.error(`[rate-limit] ${rule.name}: ${error.code ?? 'error'}`);
    return rule.whenUnavailable === 'allow';
  }
  return data === true;
}

/**
 * The caller's IP as reported by the hosting proxy. On Vercel the first
 * x-forwarded-for entry is set by Vercel itself and cannot be spoofed by the
 * client. Used only as a rate-limit identifier, never stored.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip')?.trim() || 'unknown';
}
