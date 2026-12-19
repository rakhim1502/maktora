import { TEMPLATE_OCCASIONS, type TemplateOccasion } from '@/features/templates/catalog';

/**
 * Occasions offered in S01, in the design's order. They are the template
 * catalogue's occasions, so a chosen occasion also suggests papers. "custom"
 * means the sender described their own ("Boshqa narsami?").
 */
export const LETTER_OCCASIONS = [
  'anniversary',
  'birthday',
  'distance',
  'proposal',
  'thanks',
  'apology',
  'arrival',
  'just',
] as const satisfies readonly TemplateOccasion[];

export type LetterOccasion = (typeof LETTER_OCCASIONS)[number] | 'custom';

export function isLetterOccasion(value: unknown): value is LetterOccasion {
  return (
    value === 'custom' ||
    (typeof value === 'string' && (LETTER_OCCASIONS as readonly string[]).includes(value))
  );
}

// Every catalogue occasion is offered; a new one must be added above too.
const missing = TEMPLATE_OCCASIONS.filter(
  (o) => !(LETTER_OCCASIONS as readonly string[]).includes(o),
);
if (missing.length > 0) throw new Error(`Occasions missing from the studio: ${missing.join(', ')}`);

/** Writing prompts per occasion (S03 "Qiynalyapsizmi?"): message keys under studio.prompts. */
export const PROMPT_COUNT = 3;
