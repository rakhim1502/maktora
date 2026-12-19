import 'server-only';

import { hash, verify } from '@node-rs/argon2';
import { normalizeAnswer } from '../lock';

/**
 * Lock secrets (passwords, accepted answers) are hashed with Argon2id at the
 * library's OWASP-recommended defaults (19 MiB, 2 passes). The plaintext is
 * never stored or logged; the owner can replace a secret but never read it.
 */

export function hashLockPassword(password: string): Promise<string> {
  return hash(password.normalize('NFKC'));
}

export function hashLockAnswer(answer: string): Promise<string> {
  return hash(normalizeAnswer(answer));
}

/** Constant-time comparison inside the library; false for any malformed hash. */
export async function verifyLockPassword(storedHash: string, attempt: string): Promise<boolean> {
  try {
    return await verify(storedHash, attempt.normalize('NFKC'));
  } catch {
    return false;
  }
}

/** True if the attempt matches any accepted answer. Checks them all (no early exit timing). */
export async function verifyLockAnswer(
  storedHashes: readonly string[],
  attempt: string,
): Promise<boolean> {
  const normalized = normalizeAnswer(attempt);
  if (!normalized) return false;
  const results = await Promise.all(
    storedHashes.map((stored) => verify(stored, normalized).catch(() => false)),
  );
  return results.some(Boolean);
}
