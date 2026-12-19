/**
 * The studio's nine steps (design-reference/S01–S09, StudioRail) and the
 * "sealed" page (S10). The slug is the URL segment: /create/<letterId>/<slug>.
 */
export const STUDIO_STEPS = [
  'occasion',
  'recipient',
  'letter',
  'media',
  'theme',
  'surprise',
  'privacy',
  'preview',
  'review',
] as const;

export type StudioStep = (typeof STUDIO_STEPS)[number];

export const STEP_COUNT = STUDIO_STEPS.length;

export function isStudioStep(value: string): value is StudioStep {
  return (STUDIO_STEPS as readonly string[]).includes(value);
}

/** 1-based position, as the design numbers steps ("9 tadan 3-qadam"). */
export function stepNumber(step: StudioStep): number {
  return STUDIO_STEPS.indexOf(step) + 1;
}

export function stepAt(position: number): StudioStep {
  const index = Math.min(Math.max(Math.round(position), 1), STEP_COUNT) - 1;
  return STUDIO_STEPS[index]!;
}

export function nextStep(step: StudioStep): StudioStep | null {
  return STUDIO_STEPS[stepNumber(step)] ?? null;
}

export function previousStep(step: StudioStep): StudioStep | null {
  const n = stepNumber(step);
  return n > 1 ? STUDIO_STEPS[n - 2]! : null;
}

/** /create/<id>/<step>; the studio's base path for a letter. */
export function studioPath(letterId: string, step: StudioStep | 'sent') {
  return `/create/${letterId}/${step}` as const;
}
