import { createHmac } from 'node:crypto';
import { safeEqual } from '@/lib/security/hash';
import { parseEncryptionKey } from '@/lib/security/tokens';

/**
 * The link that adds an email to an account made with Telegram.
 *
 * Supabase's own email change would also write to the account's current
 * address, a placeholder that can never receive mail, so it could not be
 * confirmed. Instead we send one link to the new address: it names the
 * account, the address and an expiry, signed with a key derived from
 * TOKEN_ENCRYPTION_KEY for this purpose only. Following it proves the person
 * reads that inbox; the server then sets the address as confirmed.
 */

export const EMAIL_ADD_TTL_SECONDS = 24 * 60 * 60;

interface Payload {
  /** account id */
  u: string;
  /** the address being added */
  e: string;
  /** language of the settings page to return to */
  l: 'uz' | 'en';
  /** expiry, unix seconds */
  x: number;
}

/** The purpose key, or null when TOKEN_ENCRYPTION_KEY is missing or malformed. */
export function emailAddKey(base64 = process.env.TOKEN_ENCRYPTION_KEY): Buffer | null {
  try {
    return createHmac('sha256', parseEncryptionKey(base64)).update('maktora/email-add/v1').digest();
  } catch {
    return null;
  }
}

const mac = (key: Buffer, body: string) =>
  createHmac('sha256', key).update(body).digest('base64url');

export function signEmailAdd(
  key: Buffer,
  input: { userId: string; email: string; locale: 'uz' | 'en' },
  now: Date = new Date(),
): string {
  const payload: Payload = {
    u: input.userId,
    e: input.email,
    l: input.locale,
    x: Math.floor(now.getTime() / 1000) + EMAIL_ADD_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${mac(key, body)}`;
}

/** The account, address and language, or null if tampered with, malformed or expired. */
export function verifyEmailAdd(
  key: Buffer,
  token: unknown,
  now: Date = new Date(),
): { userId: string; email: string; locale: 'uz' | 'en' } | null {
  if (typeof token !== 'string' || token.length > 1024) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature || !safeEqual(signature, mac(key, body))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Payload;
    if (typeof p.u !== 'string' || typeof p.e !== 'string' || typeof p.x !== 'number') return null;
    if (p.x < Math.floor(now.getTime() / 1000)) return null;
    return { userId: p.u, email: p.e, locale: p.l === 'en' ? 'en' : 'uz' };
  } catch {
    return null;
  }
}
