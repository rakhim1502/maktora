import 'server-only';

import { createHmac } from 'node:crypto';
import { safeEqual } from '@/lib/security/hash';

/**
 * Cookies of a locked letter, both HMAC-signed with UNLOCK_COOKIE_SECRET:
 *
 *  - unlocked: set after a correct password or answer; lets this browser read
 *    the letter for UNLOCK_TTL_SECONDS. It is bound to the letter and to its
 *    current lock, so changing the lock (allowed until the first opening)
 *    makes earlier unlocks invalid.
 *  - attempts: how many wrong answers this browser has given, so the sender's
 *    hint appears after the third (C1). Signed, so it cannot be raised to see
 *    the hint early. Guessing itself is limited by the rate limits, not by
 *    this cookie.
 *
 * Cookie names carry a pseudonym of the letter, never its id or token.
 */

export const UNLOCK_TTL_SECONDS = 12 * 60 * 60;
export const ATTEMPTS_TTL_SECONDS = 24 * 60 * 60;

const mac = (secret: string, ...parts: (string | number)[]) =>
  createHmac('sha256', secret).update(parts.join('\u0000')).digest('base64url');

export function cookieNames(secret: string, letterId: string) {
  const id = mac(secret, 'name', letterId).slice(0, 16);
  return { unlocked: `mk_u_${id}`, attempts: `mk_t_${id}` };
}

/** Changes whenever the letter's lock changes. */
export function lockFingerprint(lock: {
  type: string;
  passwordHash: string | null;
  question: string | null;
}): string {
  return `${lock.type}:${lock.passwordHash ?? ''}:${lock.question ?? ''}`;
}

export function signUnlock(
  secret: string,
  letterId: string,
  fingerprint: string,
  now: Date,
): string {
  const expires = Math.floor(now.getTime() / 1000) + UNLOCK_TTL_SECONDS;
  return `${expires}.${mac(secret, 'unlock', letterId, fingerprint, expires)}`;
}

export function verifyUnlock(
  secret: string,
  value: string | undefined,
  letterId: string,
  fingerprint: string,
  now: Date,
): boolean {
  if (!value) return false;
  const [expiresText, signature] = value.split('.');
  const expires = Number(expiresText);
  if (!Number.isInteger(expires) || !signature) return false;
  if (expires * 1000 <= now.getTime()) return false;
  return safeEqual(signature, mac(secret, 'unlock', letterId, fingerprint, expires));
}

export function signAttempts(secret: string, letterId: string, count: number): string {
  return `${count}.${mac(secret, 'attempts', letterId, count)}`;
}

export function readAttempts(secret: string, value: string | undefined, letterId: string): number {
  if (!value) return 0;
  const [countText, signature] = value.split('.');
  const count = Number(countText);
  if (!Number.isInteger(count) || count < 0 || count > 1000 || !signature) return 0;
  return safeEqual(signature, mac(secret, 'attempts', letterId, count)) ? count : 0;
}
