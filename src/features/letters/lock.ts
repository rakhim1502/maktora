import { z } from 'zod';

/**
 * Locks (S07 "Qulf"): none, a password, or a question only the recipient can
 * answer, with several accepted answers and an optional hint shown after
 * three wrong tries. Secrets are hashed on the server (server/secrets.ts);
 * the owner can replace them but never read them back.
 */

export const LOCK_PASSWORD_MIN = 4;
export const LOCK_PASSWORD_MAX = 128;
export const LOCK_ANSWER_MAX = 80;
export const LOCK_ANSWERS_MAX = 10;
export const LOCK_QUESTION_MAX = 200;
export const LOCK_HINT_MAX = 200;
/** Wrong answers before the hint appears ("Uch urinishdan keyingi ishora"). */
export const HINT_AFTER_ATTEMPTS = 3;

/**
 * How an answer is compared: case, spacing, Unicode form and the many
 * apostrophes of Uzbek Latin (ʻ ‘ ’ ʼ ' `) do not matter, nor does
 * punctuation at either end. "Chilonzor yo‘li", "chilonzor  yo'li." match.
 */
export function normalizeAnswer(answer: string): string {
  return answer
    .normalize('NFKC')
    .toLocaleLowerCase('uz')
    .replace(/[ʻʼ‘’'`´]/gu, "'")
    .replace(/\s+/gu, ' ')
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '');
}

const answerSchema = z
  .string()
  .trim()
  .min(1, 'lockAnswerRequired')
  .max(LOCK_ANSWER_MAX, 'lockAnswerTooLong')
  .refine((value) => normalizeAnswer(value).length > 0, 'lockAnswerRequired');

/** What the studio submits for the lock. Secrets travel once, over HTTPS, to be hashed. */
export const lockInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({
    type: z.literal('password'),
    /** Omitted to keep the password already set. */
    password: z
      .string()
      .min(LOCK_PASSWORD_MIN, 'lockPasswordTooShort')
      .max(LOCK_PASSWORD_MAX, 'lockPasswordTooLong')
      .optional(),
  }),
  z.object({
    type: z.literal('question'),
    question: z
      .string()
      .trim()
      .min(1, 'lockQuestionRequired')
      .max(LOCK_QUESTION_MAX, 'lockQuestionTooLong'),
    /** Omitted to keep the answers already set; otherwise they replace them. */
    answers: z
      .array(answerSchema)
      .min(1, 'lockAnswerRequired')
      .max(LOCK_ANSWERS_MAX, 'lockAnswersTooMany')
      .optional(),
    hint: z.string().trim().max(LOCK_HINT_MAX, 'lockHintTooLong').optional(),
  }),
]);

export type LockInput = z.infer<typeof lockInputSchema>;

/** What the studio may know about a saved lock: never the secrets. */
export interface LockSummary {
  type: 'none' | 'password' | 'question';
  hasPassword: boolean;
  question: string | null;
  hint: string | null;
  answerCount: number;
}
