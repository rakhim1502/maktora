import type { MediaKind } from '@/features/media/rules';
import type { LetterDoc } from './document';
import type { LockSummary } from './lock';
import type { LetterOccasion } from './occasions';
import type { ExpiryPolicy, LocalDateTime } from './schedule';
import type { SurpriseKindInput } from './schemas';
import type { ThemeOverrides } from './theme';

/**
 * The studio's view of a letter: everything the sender may see and edit,
 * nothing secret (no token, no password or answer hashes). Built on the
 * server from the database rows (server/queries.ts) and kept in the studio's
 * state while the sender works.
 */

export interface StudioPage {
  id: string;
  content: LetterDoc;
}

export interface StudioMedia {
  id: string;
  type: MediaKind;
  status: 'pending' | 'ready' | 'failed';
  fileName: string | null;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  caption: string | null;
  transcript: string | null;
  sortOrder: number;
  /** Short-lived signed URL for the sender's own preview; null if unavailable. */
  url: string | null;
}

export interface StudioSurprise {
  kind: SurpriseKindInput;
  content: string;
  reveal: 'after_letter' | 'after_photos' | 'at_time';
  revealAt: LocalDateTime | null;
  countdownTo: string | null;
  confirmFirst: boolean;
}

export interface StudioSchedule extends LocalDateTime {
  timeZone: string;
}

export interface StudioDraft {
  id: string;
  version: number;
  status: 'draft' | 'published' | 'revoked';
  currentStep: number;
  occasion: LetterOccasion | null;
  occasionCustom: string | null;
  recipientName: string | null;
  senderName: string | null;
  signature: string | null;
  deliveryChannel: 'link' | 'email';
  recipientEmail: string | null;
  fontStyle: 'serif' | 'sans';
  templateSlug: string;
  theme: ThemeOverrides;
  schedule: StudioSchedule | null;
  expiryPolicy: ExpiryPolicy;
  notifyOnOpen: boolean;
  pages: StudioPage[];
  surprise: StudioSurprise | null;
  lock: LockSummary;
  media: StudioMedia[];
  publishedAt: string | null;
  firstOpenedAt: string | null;
}

/** The sender's own account details the studio shows (sign-off, clock). */
export interface StudioAuthor {
  displayName: string | null;
  timeZone: string;
  /** D7 "Imzo uslubi": how the name is written under the letter. */
  signatureStyle?: 'script' | 'serif';
  /** D8: what the sender sees of the recipient's visit (told on the last screen). */
  analyticsLevel?: 'full' | 'basic' | 'off';
}

/** An empty draft, as the database creates one (S01 before saving; the demo studio). */
export function blankDraft(id: string, fields: Partial<StudioDraft> = {}): StudioDraft {
  return {
    id,
    version: 1,
    status: 'draft',
    currentStep: 1,
    occasion: null,
    occasionCustom: null,
    recipientName: null,
    senderName: null,
    signature: null,
    deliveryChannel: 'link',
    recipientEmail: null,
    fontStyle: 'serif',
    templateSlug: 'oq-ahd',
    theme: {},
    schedule: null,
    expiryPolicy: 'never',
    notifyOnOpen: true,
    pages: [],
    surprise: null,
    lock: { type: 'none', hasPassword: false, question: null, hint: null, answerCount: 0 },
    media: [],
    publishedAt: null,
    firstOpenedAt: null,
    ...fields,
  };
}
