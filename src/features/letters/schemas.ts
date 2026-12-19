import { z } from 'zod';
import { letterDocSchema, PAGES_MAX } from './document';
import { LETTER_OCCASIONS } from './occasions';
import { EXPIRY_POLICIES } from './schedule';
import { STEP_COUNT } from './steps';
import { themeOverridesSchema } from './theme';

/**
 * What the studio sends to the server. Drafts are saved while the sender
 * types, so these accept half-finished values (an empty name, an unfinished
 * email address); completeness is checked when the letter is sealed
 * (readiness.ts). Lengths match the database's own checks.
 */

export const RECIPIENT_NAME_MAX = 80;
export const SENDER_NAME_MAX = 80;
export const SIGNATURE_MAX = 80;
export const OCCASION_CUSTOM_MAX = 60;
export const SURPRISE_CONTENT_MAX = 140;

const text = (max: number) =>
  z
    .string()
    .max(max * 2) // generous before trimming; the transform enforces `max`
    .transform((value) => value.replace(/\s+/gu, ' ').trim().slice(0, max))
    .transform((value) => value || null);

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const timeZone = z
  .string()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz }).format(0);
      return true;
    } catch {
      return false;
    }
  });

export const scheduleInputSchema = z
  .object({ date: localDate, time: localTime, timeZone })
  .strict();
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;

export const pageInputSchema = z.object({ id: z.uuid(), content: letterDocSchema }).strict();

export const draftPatchSchema = z
  .object({
    currentStep: z.number().int().min(1).max(STEP_COUNT),
    occasion: z.enum([...LETTER_OCCASIONS, 'custom']).nullable(),
    occasionCustom: text(OCCASION_CUSTOM_MAX).nullable(),
    recipientName: text(RECIPIENT_NAME_MAX).nullable(),
    senderName: text(SENDER_NAME_MAX).nullable(),
    signature: text(SIGNATURE_MAX).nullable(),
    deliveryChannel: z.enum(['link', 'email']),
    recipientEmail: z
      .string()
      .max(254)
      .transform((value) => value.trim() || null)
      .nullable(),
    fontStyle: z.enum(['serif', 'sans']),
    templateSlug: z.string().regex(/^[a-z0-9-]{1,60}$/),
    theme: themeOverridesSchema,
    /** null clears it: the letter opens as soon as it is sealed. */
    schedule: scheduleInputSchema.nullable(),
    expiryPolicy: z.enum(EXPIRY_POLICIES),
    notifyOnOpen: z.boolean(),
    pages: z.array(pageInputSchema).min(1).max(PAGES_MAX),
  })
  .partial()
  .strict();

export type DraftPatch = z.input<typeof draftPatchSchema>;
export type ParsedDraftPatch = z.output<typeof draftPatchSchema>;

export const SURPRISE_KINDS = [
  'inner_envelope',
  'hidden_page',
  'scratch',
  'gift_code',
  'countdown',
] as const;
export type SurpriseKindInput = (typeof SURPRISE_KINDS)[number];
export const SURPRISE_REVEALS = ['after_letter', 'after_photos', 'at_time'] as const;

export const surpriseInputSchema = z
  .object({
    kind: z.enum(SURPRISE_KINDS),
    content: z
      .string()
      .max(SURPRISE_CONTENT_MAX * 2)
      .transform((value) => value.trim().slice(0, SURPRISE_CONTENT_MAX)),
    reveal: z.enum(SURPRISE_REVEALS),
    /** For reveal "at_time": on the letter's opening clock. */
    revealAt: z.object({ date: localDate, time: localTime }).strict().nullable(),
    /** For a countdown: the day being counted down to. */
    countdownTo: localDate.nullable(),
    confirmFirst: z.boolean(),
  })
  .strict();

export type SurpriseInput = z.input<typeof surpriseInputSchema>;

/** S02: a recipient address is checked as the sender types and again when sealing. */
export const recipientEmailSchema = z.email().max(254);
