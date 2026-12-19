/**
 * Who may see what at /letter/[token]. Pure, so every rule is unit-tested;
 * the server loader feeds it the stored letter and the unlock state, and
 * sends content to the browser only when the answer is `open`.
 *
 * Order matters and follows the approved data flow (PHASE-0-AUDIT §3.4):
 * a revoked or expired letter says so even if it is locked; a letter that is
 * not yet due shows only its envelope and countdown, before any lock.
 */

export type AccessDecision =
  | { state: 'notFound' }
  | { state: 'revoked' }
  | { state: 'expired' }
  | { state: 'notYet'; opensAt: Date }
  | { state: 'locked' }
  | { state: 'open' };

export interface StoredLetterAccess {
  status: 'draft' | 'published' | 'revoked';
  expiresAt: Date | null;
  scheduledAt: Date | null;
  lockType: 'none' | 'password' | 'question';
}

export function decideAccess(
  letter: StoredLetterAccess | null,
  input: { now: Date; unlocked: boolean },
): AccessDecision {
  if (!letter || letter.status === 'draft') return { state: 'notFound' };
  if (letter.status === 'revoked') return { state: 'revoked' };
  if (letter.expiresAt && letter.expiresAt.getTime() <= input.now.getTime()) {
    return { state: 'expired' };
  }
  if (letter.scheduledAt && letter.scheduledAt.getTime() > input.now.getTime()) {
    return { state: 'notYet', opensAt: letter.scheduledAt };
  }
  if (letter.lockType !== 'none' && !input.unlocked) return { state: 'locked' };
  return { state: 'open' };
}

/**
 * Whether the surprise's content may be sent now. A surprise set to open "at a
 * set time" stays on the server until then; the others are part of the letter
 * and are revealed by the ceremony's order (after the letter or the photos).
 */
export function surpriseIsDue(
  surprise: { reveal: 'after_letter' | 'after_photos' | 'at_time'; revealAt: Date | null },
  now: Date,
): boolean {
  if (surprise.reveal !== 'at_time' || !surprise.revealAt) return true;
  return surprise.revealAt.getTime() <= now.getTime();
}
