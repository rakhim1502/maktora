import 'server-only';

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Share-link tokens (audit §4.1).
 *
 * A token is 32 random bytes (256 bits) as base64url: 43 characters from
 * [A-Za-z0-9_-]. The database stores:
 *   • SHA-256(token) — the only value used to find a letter, and
 *   • AES-256-GCM(token) under TOKEN_ENCRYPTION_KEY — so the owner can copy
 *     the link again later. A database leak alone yields no working link.
 */

export const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/** Cheap shape check before any database work: malformed tokens are "not found". */
export function isWellFormedToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

/** SHA-256 of the token: the lookup key (`letters.public_token_hash`). */
export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/** The hash as PostgREST expects a bytea value. */
export function hashTokenForQuery(token: string): string {
  return `\\x${hashToken(token).toString('hex')}`;
}

// ── Encryption of the stored token ─────────────────────────────────────────

const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 'v1';

export class TokenKeyError extends Error {
  constructor() {
    super('TOKEN_ENCRYPTION_KEY must be 32 random bytes, base64-encoded (see .env.example).');
    this.name = 'TokenKeyError';
  }
}

/** Decodes and checks a base64 key; throws TokenKeyError if it is not 32 bytes. */
export function parseEncryptionKey(base64: string | undefined): Buffer {
  const key = Buffer.from(base64 ?? '', 'base64');
  if (key.length !== 32) throw new TokenKeyError();
  return key;
}

/**
 * Encrypts a token as `v1.<iv>.<ciphertext+tag>` (base64url parts). The
 * letter id is bound as associated data, so a ciphertext copied onto another
 * letter's row will not decrypt.
 */
export function encryptToken(token: string, key: Buffer, letterId: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(letterId, 'utf8'));
  const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return `${VERSION}.${iv.toString('base64url')}.${body.toString('base64url')}`;
}

/** Returns the token, or null if the value was tampered with, re-bound or the key changed. */
export function decryptToken(payload: string, key: Buffer, letterId: string): string | null {
  const [version, ivPart, bodyPart] = payload.split('.');
  if (version !== VERSION || !ivPart || !bodyPart) return null;
  try {
    const iv = Buffer.from(ivPart, 'base64url');
    const body = Buffer.from(bodyPart, 'base64url');
    if (iv.length !== IV_BYTES || body.length <= TAG_BYTES) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(letterId, 'utf8'));
    decipher.setAuthTag(body.subarray(body.length - TAG_BYTES));
    const token = Buffer.concat([
      decipher.update(body.subarray(0, body.length - TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
    return isWellFormedToken(token) ? token : null;
  } catch {
    return null;
  }
}
