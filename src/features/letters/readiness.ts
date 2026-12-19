import type { PlanLimits } from '@/config/plans';
import { templateBySlug } from './theme';
import { isEmptyDoc } from './document';
import type { StudioDraft } from './model';
import { zonedToUtc } from './schedule';
import { recipientEmailSchema } from './schemas';
import type { StudioStep } from './steps';

/**
 * Can this letter be sealed? Used by S09 to list what still needs doing (each
 * issue links to its step) and by the server to refuse an incomplete letter.
 * Blockers stop sealing; warnings are shown but do not (S09: "one photo did
 * not upload and will not be included").
 */

export type ReadinessCode =
  | 'recipientMissing'
  | 'recipientEmailInvalid'
  | 'letterEmpty'
  | 'mediaUploading'
  | 'mediaFailed'
  | 'photosOverLimit'
  | 'filmNotIncluded'
  | 'voiceTooLong'
  | 'surpriseEmpty'
  | 'surpriseTimeMissing'
  | 'countdownDateMissing'
  | 'hiddenPageNotIncluded'
  | 'passwordMissing'
  | 'answersMissing'
  | 'locksNotIncluded'
  | 'scheduleInPast'
  | 'templateNotIncluded'
  | 'noLetterLeft';

export interface ReadinessIssue {
  code: ReadinessCode;
  step: StudioStep;
  severity: 'blocker' | 'warning';
  /** For counts in the message ("2 photos did not upload"). */
  count?: number;
}

export interface ReadinessInput {
  draft: StudioDraft;
  limits: PlanLimits | null;
  canPublish: boolean;
  now: Date;
}

export function checkReadiness({
  draft,
  limits,
  canPublish,
  now,
}: ReadinessInput): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];
  const add = (
    code: ReadinessCode,
    step: StudioStep,
    severity: 'blocker' | 'warning' = 'blocker',
    count?: number,
  ) =>
    issues.push(count === undefined ? { code, step, severity } : { code, step, severity, count });

  // S02
  if (!draft.recipientName?.trim()) add('recipientMissing', 'recipient');
  if (
    draft.deliveryChannel === 'email' &&
    !recipientEmailSchema.safeParse(draft.recipientEmail ?? '').success
  ) {
    add('recipientEmailInvalid', 'recipient');
  }

  // S03
  if (draft.pages.length === 0 || isEmptyDoc(draft.pages[0]!.content)) add('letterEmpty', 'letter');

  // S04
  const pending = draft.media.filter((m) => m.status === 'pending').length;
  if (pending > 0) add('mediaUploading', 'media', 'blocker', pending);
  const failed = draft.media.filter((m) => m.status === 'failed').length;
  if (failed > 0) add('mediaFailed', 'media', 'warning', failed);
  const ready = draft.media.filter((m) => m.status === 'ready');
  if (limits) {
    const photos = ready.filter((m) => m.type === 'photo').length;
    if (photos > limits.photosPerLetter)
      add('photosOverLimit', 'media', 'blocker', limits.photosPerLetter);
    if (!limits.film && ready.some((m) => m.type === 'video')) add('filmNotIncluded', 'media');
    if (
      ready.some(
        (m) => m.type === 'audio' && (m.durationSeconds ?? 0) > limits.voiceNoteSeconds + 1,
      )
    ) {
      add('voiceTooLong', 'media', 'blocker', limits.voiceNoteSeconds);
    }
  }

  // S05
  if (limits && !limits.atelierTemplates && templateBySlug(draft.templateSlug).tier === 'atelier') {
    add('templateNotIncluded', 'theme');
  }

  // S06
  const surprise = draft.surprise;
  if (surprise) {
    if (surprise.kind !== 'countdown' && !surprise.content.trim()) add('surpriseEmpty', 'surprise');
    if (surprise.kind === 'countdown' && !surprise.countdownTo)
      add('countdownDateMissing', 'surprise');
    if (surprise.reveal === 'at_time' && !surprise.revealAt) add('surpriseTimeMissing', 'surprise');
    if (limits && !limits.hiddenPage && surprise.kind === 'hidden_page')
      add('hiddenPageNotIncluded', 'surprise');
  }

  // S07
  if (draft.lock.type === 'password' && !draft.lock.hasPassword) add('passwordMissing', 'privacy');
  if (draft.lock.type === 'question' && draft.lock.answerCount === 0)
    add('answersMissing', 'privacy');
  if (limits && !limits.locksAndScheduling && (draft.lock.type !== 'none' || draft.schedule)) {
    add('locksNotIncluded', 'privacy');
  }
  if (draft.schedule && draft.status === 'draft') {
    const at = zonedToUtc(draft.schedule, draft.schedule.timeZone);
    if (!at || at.getTime() <= now.getTime()) add('scheduleInPast', 'privacy');
  }

  // S09
  if (draft.status === 'draft' && !canPublish) add('noLetterLeft', 'review');

  return issues;
}

export const hasBlockers = (issues: readonly ReadinessIssue[]) =>
  issues.some((i) => i.severity === 'blocker');
