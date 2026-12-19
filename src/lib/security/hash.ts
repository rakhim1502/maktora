import 'server-only';

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/** Hex SHA-256, e.g. for `email_log.to_hash` (lower-cased, trimmed email). */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Hashes an email the same way everywhere, so support can match a complaint. */
export function emailHash(email: string): string {
  return sha256Hex(email.trim().toLowerCase());
}

/**
 * Keyed, domain-separated pseudonym for rate-limit keys. IP addresses are a
 * small space, so a plain hash could be reversed; an HMAC with a server secret
 * cannot. Rotating the secret simply resets the limits.
 */
export function pseudonymize(secret: string, domain: string, value: string): string {
  return createHmac('sha256', secret).update(`${domain}\u0000${value}`, 'utf8').digest('hex');
}

/** Constant-time comparison of two strings (false when lengths differ). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}
