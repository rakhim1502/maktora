import type { LetterDoc } from '@/features/letters/document';
import type { SurpriseKindInput } from '@/features/letters/schemas';
import type { ResolvedTheme } from '@/features/letters/theme';

/**
 * What the recipient's browser receives. Built on the server only after every
 * access rule has passed (see access.ts); nothing here identifies the letter
 * in the database, the sender's account, or anything the sender keeps private
 * (lock secrets, the recipient's email, delivery records).
 */

/** The names and look shared by every recipient screen, even before opening. */
export interface RecipientCover {
  recipientName: string;
  senderName: string;
  theme: ResolvedTheme;
}

export interface RecipientMedia {
  id: string;
  type: 'photo' | 'audio' | 'video';
  caption: string | null;
  transcript: string | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

export type RecipientSurprise = {
  kind: SurpriseKindInput;
  confirmFirst: boolean;
  reveal: 'after_letter' | 'after_photos' | 'at_time';
  /** For a countdown: the moment being counted down to (ISO). */
  countdownTo: string | null;
} & (
  | { due: true; content: string }
  /** Opens at a set time that has not come yet: no content is sent. */
  | { due: false; revealAt: string }
);

export interface RecipientLetter extends RecipientCover {
  fontStyle: 'serif' | 'sans';
  pages: LetterDoc[];
  signature: string | null;
  /** City of the sender's clock, or null if unknown ("Toshkent"). */
  placeId: string | null;
  placeFallback: string;
  /** When it was sealed (ISO), shown on the letter and the signature screen. */
  sealedAt: string;
  /** When it was first opened (ISO), or null if this is the first time. */
  firstOpenedAt: string | null;
  /** The sender's clock, for dates on the letter. */
  timeZone: string;
  media: RecipientMedia[];
  surprise: RecipientSurprise | null;
  words: number;
  minutes: number;
  /** D7: the sender's handwriting for their name ("script") or printed italics. */
  signatureStyle: 'script' | 'serif';
  /** D8: what the sender will see of this visit, said on the last screen. */
  senderSees: 'full' | 'basic' | 'off';
}

/** What /letter/[token] renders, decided on the server. */
export type RecipientView =
  | { state: 'notFound' | 'revoked' | 'expired' | 'unavailable' }
  | { state: 'notYet'; cover: RecipientCover; opensAt: string; timeZone: string }
  | {
      state: 'locked';
      cover: RecipientCover;
      lock:
        | { type: 'password' }
        | { type: 'question'; question: string; hint: string | null; attemptsLeft: number };
    }
  | { state: 'open'; letter: RecipientLetter; isOwner: boolean };

/** The four reactions of C10, stored by key. */
export const REACTIONS = ['smiling', 'tearful', 'callMe', 'keepForever'] as const;
export type ReactionKey = (typeof REACTIONS)[number];
export const REACTION_MESSAGE_MAX = 1000;

/** Recipient-side moments recorded for the sender's analytics (D6). */
export const RECIPIENT_EVENTS = [
  'seal_broken',
  'read_to_end',
  'photo_viewed',
  'audio_played',
  'video_played',
  'surprise_opened',
  'stage_time',
] as const;
export type RecipientEventType = (typeof RECIPIENT_EVENTS)[number];

/** The moments whose time is measured (D6 "Qayerda ko‘proq to‘xtadi"). */
export const TIMED_STAGES = ['message', 'gallery', 'voice', 'surprise', 'signature'] as const;
export type TimedStage = (typeof TIMED_STAGES)[number];
/** One moment is never counted for longer than this (a tab left open overnight). */
export const STAGE_SECONDS_MAX = 30 * 60;

/** Event details: which photo (photo_viewed), or which moment and for how long (stage_time). */
export interface RecipientEventValue {
  index?: number;
  stage?: TimedStage;
  seconds?: number;
}
