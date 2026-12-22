import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { parseEncryptionKey } from '@/lib/security/tokens';
import { sha256Hex } from '@/lib/security/hash';

/**
 * "Telegram orqali kirish": the pieces both sides share, the site (actions)
 * and the bot (webhook). See supabase/migrations/*_telegram_phone_login.sql
 * for the whole round trip.
 */

/** A request lives this long; the code the bot sends, less. */
export const LOGIN_SECONDS = 15 * 60;
export const CODE_SECONDS = 5 * 60;
/** Wrong codes allowed per request, and codes the bot sends per request. */
export const MAX_ATTEMPTS = 5;
export const MAX_CODES = 3;
export const CODE_LENGTH = 6;

/** The browser's half of a request: `<id>.<secret>`, httpOnly. */
export const LOGIN_COOKIE = 'mk_tgl';

/**
 * The number as digits with its country code, or null. Nine digits are taken
 * as an Uzbek number without +998 (90 123 45 67).
 */
export function normalizePhone(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 32) return null;
  if (!/^[\d\s()+\-.]+$/.test(input.trim())) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 9) digits = `998${digits}`;
  if (digits.length < 10 || digits.length > 15 || digits.startsWith('0')) return null;
  return digits;
}

/** The key for phone hashes, derived from TOKEN_ENCRYPTION_KEY; null when it is missing. */
export function phoneKey(base64 = process.env.TOKEN_ENCRYPTION_KEY): Buffer | null {
  try {
    return createHmac('sha256', parseEncryptionKey(base64))
      .update('maktora/telegram-phone/v1')
      .digest();
  } catch {
    return null;
  }
}

export function phoneHash(key: Buffer, digits: string): string {
  return createHmac('sha256', key).update(digits).digest('hex');
}

/** A fresh request: the browser's secret (kept as a hash) and the t.me start token. */
export function newLoginSecrets(): { secret: string; browserHash: string; startToken: string } {
  const secret = randomBytes(32).toString('base64url');
  return {
    secret,
    browserHash: sha256Hex(secret),
    startToken: randomBytes(24).toString('base64url'),
  };
}

export function newCode(): string {
  return String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
}

/** Bound to the request, so a code is worthless anywhere else. */
export function codeHash(loginId: string, code: string): string {
  return sha256Hex(`${loginId}:${code}`);
}

export function encodeLoginCookie(id: string, secret: string): string {
  return `${id}.${secret}`;
}

export function decodeLoginCookie(
  value: string | undefined,
): { id: string; secret: string } | null {
  if (!value) return null;
  const match = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(value);
  return match ? { id: match[1]!, secret: match[2]! } : null;
}

/** Six digits, ignoring spaces the person may type. */
export function cleanCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.replace(/\s/g, '');
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code) ? code : null;
}

/**
 * The secret Telegram sends with every webhook call
 * (X-Telegram-Bot-Api-Secret-Token), derived from the bot token so there is
 * nothing more to configure.
 */
export function webhookSecret(botToken: string): string {
  return createHmac('sha256', botToken).update('maktora/telegram-webhook/v1').digest('base64url');
}

/** The t.me link that opens the bot with this request. */
export function botStartUrl(username: string, startToken: string): string {
  return `https://t.me/${username}?start=${startToken}`;
}
