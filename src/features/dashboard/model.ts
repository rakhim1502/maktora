import { plainText, type LetterDoc } from '@/features/letters/document';
import type { LetterOccasion } from '@/features/letters/occasions';
import {
  STAGE_SECONDS_MAX,
  TIMED_STAGES,
  type ReactionKey,
  type TimedStage,
} from '@/features/recipient/model';

/**
 * The dashboard's view of letters (D1–D6). Pure: no database, no clock of its
 * own. Server queries (server/queries.ts) fill these shapes; pages and the
 * dev fixture render them.
 */

// ── Lists ────────────────────────────────────────────────────────────────────

/**
 * The list filters. "Hammasi", "Qoralamalar", "Rejalashtirilgan" and
 * "Ochilgan" are the design's (D2–D5); "Muhrlangan" (every sealed letter) and
 * "Olib qo‘yilgan" (put away from the lists) complete the set the spec asks
 * for (published and archived letters).
 */
export const LETTER_TABS = ['all', 'drafts', 'scheduled', 'sealed', 'opened', 'archived'] as const;
export type LetterTab = (typeof LETTER_TABS)[number];

export const PAGE_SIZE = 20;

/** Where a letter stands, worked out from its dates (the database keeps only draft/published/revoked). */
export type LetterState = 'draft' | 'scheduled' | 'delivered' | 'opened' | 'revoked' | 'expired';

export function letterState(
  letter: {
    status: 'draft' | 'published' | 'revoked';
    scheduledAt: string | null;
    firstOpenedAt: string | null;
    expiresAt: string | null;
  },
  now: Date,
): LetterState {
  if (letter.status === 'draft') return 'draft';
  if (letter.status === 'revoked') return 'revoked';
  if (letter.firstOpenedAt) return 'opened';
  if (letter.expiresAt && new Date(letter.expiresAt).getTime() <= now.getTime()) return 'expired';
  if (letter.scheduledAt && new Date(letter.scheduledAt).getTime() > now.getTime())
    return 'scheduled';
  return 'delivered';
}

export interface EnvelopeLook {
  paper: string;
  liner: string;
  seal: string;
  monogram: string;
}

export interface LetterListItem {
  id: string;
  /** The letter's own first words, or null if it has none yet. */
  title: string | null;
  recipientName: string | null;
  occasion: LetterOccasion | null;
  occasionCustom: string | null;
  state: LetterState;
  /** 1–9: where a draft was left. */
  currentStep: number;
  scheduledAt: string | null;
  /** The zone the opening time was set in (D4 shows times in it). */
  revealTimeZone: string;
  publishedAt: string | null;
  firstOpenedAt: string | null;
  updatedAt: string;
  archived: boolean;
  lock: 'none' | 'password' | 'question';
  deliveryChannel: 'link' | 'email';
  deliveredAt: string | null;
  look: EnvelopeLook;
  /** The recipient's latest reaction, if any. */
  reaction: ReactionKey | null;
  replied: boolean;
  /** Opened letters: whether the recipient reached the signature (needs full analytics). */
  readToEnd: boolean | null;
  /** Opened letters: measured seconds with the letter, null if none were measured. */
  readSeconds: number | null;
}

export interface LetterCounts {
  all: number;
  drafts: number;
  scheduled: number;
  sealed: number;
  opened: number;
  archived: number;
}

export interface LetterPage {
  items: LetterListItem[];
  total: number;
  page: number;
  pageCount: number;
}

// ── Search and paging ────────────────────────────────────────────────────────

export const SEARCH_MAX = 60;

/**
 * The search text, made safe to put inside a PostgREST filter: characters
 * with a meaning there (`,` `(` `)` `*` `%` `_` `\` `:` `"`) are dropped,
 * spaces collapsed.
 */
export function cleanSearch(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFC')
    .replace(/[,()*%_\\:"]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, SEARCH_MAX);
}

export function parsePage(value: unknown): number {
  const n = typeof value === 'string' ? Number.parseInt(value, 10) : NaN;
  return Number.isFinite(n) && n >= 1 && n <= 10_000 ? n : 1;
}

export function isLetterTab(value: unknown): value is LetterTab {
  return typeof value === 'string' && (LETTER_TABS as readonly string[]).includes(value);
}

// ── Titles ───────────────────────────────────────────────────────────────────

export const TITLE_MAX = 60;

/**
 * A letter's title for the lists: its first sentence (or line), cut at a word
 * near 60 characters. The studio stores it whenever the first page is saved.
 */
export function titleFromDoc(doc: Pick<LetterDoc, 'content'>): string | null {
  const text = plainText(doc).replace(/\s+/gu, ' ').trim();
  if (!text) return null;
  const sentence = /^(.+?[.!?…])(\s|$)/u.exec(text)?.[1] ?? text;
  if (sentence.length <= TITLE_MAX) return sentence.replace(/[.]$/u, '');
  const cut = sentence.slice(0, TITLE_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > 30 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/u, '')}…`;
}

// ── Letter detail and analytics (D6) ─────────────────────────────────────────

export { TIMED_STAGES, STAGE_SECONDS_MAX, type TimedStage };

export interface ActivityInput {
  views: { id: string; openedAt: string }[];
  events: { viewId: string | null; type: string; value: unknown; createdAt: string }[];
  reactions: { reaction: string; message: string | null; createdAt: string }[];
  photoCount: number;
}

export type TimelineEntry =
  | { kind: 'opened'; at: string }
  | { kind: 'sealBroken'; at: string }
  | { kind: 'readToEnd'; at: string }
  | { kind: 'photos'; at: string; seen: number; total: number }
  | { kind: 'audio'; at: string; times: number }
  | { kind: 'video'; at: string; times: number }
  | { kind: 'surprise'; at: string }
  | { kind: 'reaction'; at: string; reaction: string }
  | { kind: 'reopened'; at: string };

export interface LetterActivity {
  openCount: number;
  /** Total measured seconds with the letter, or null when nothing was measured. */
  seconds: number | null;
  photosSeen: number;
  photoCount: number;
  audioPlays: number;
  videoPlays: number;
  readToEnd: boolean;
  /** Seconds per moment, only the moments that were measured, longest first kept in design order. */
  stages: { stage: TimedStage; seconds: number }[];
  /** The first visit, moment by moment, then later visits and the reply. */
  timeline: TimelineEntry[];
}

function stageTime(value: unknown): { stage: TimedStage; seconds: number } | null {
  if (!value || typeof value !== 'object') return null;
  const { stage, seconds } = value as { stage?: unknown; seconds?: unknown };
  if (!(TIMED_STAGES as readonly unknown[]).includes(stage)) return null;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  return { stage: stage as TimedStage, seconds: Math.min(Math.round(seconds), STAGE_SECONDS_MAX) };
}

function photoIndex(value: unknown): number | null {
  if (!value || typeof value !== 'object') return null;
  const index = (value as { index?: unknown }).index;
  return typeof index === 'number' && Number.isInteger(index) && index >= 0 ? index : null;
}

/** D6's numbers and timeline from the raw rows. Visits are counted, never described. */
export function summarizeActivity(input: ActivityInput): LetterActivity {
  const views = [...input.views].sort((a, b) => a.openedAt.localeCompare(b.openedAt));
  const events = [...input.events].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const stageTotals = new Map<TimedStage, number>();
  const photos = new Set<number>();
  let audioPlays = 0;
  let videoPlays = 0;
  let readToEnd = false;
  for (const event of events) {
    if (event.type === 'stage_time') {
      const t = stageTime(event.value);
      if (t) stageTotals.set(t.stage, (stageTotals.get(t.stage) ?? 0) + t.seconds);
    } else if (event.type === 'photo_viewed') {
      const i = photoIndex(event.value);
      if (i !== null) photos.add(i);
    } else if (event.type === 'audio_played') audioPlays++;
    else if (event.type === 'video_played') videoPlays++;
    else if (event.type === 'read_to_end') readToEnd = true;
  }

  const stages = TIMED_STAGES.flatMap((stage) => {
    const seconds = stageTotals.get(stage);
    return seconds ? [{ stage, seconds }] : [];
  });
  const total = stages.reduce((sum, s) => sum + s.seconds, 0);

  // Timeline: the first visit in detail, then each return, then the reply.
  const timeline: TimelineEntry[] = [];
  const first = views[0];
  if (first) {
    timeline.push({ kind: 'opened', at: first.openedAt });
    const own = events.filter((e) => e.viewId === first.id);
    const firstOf = (type: string) => own.find((e) => e.type === type)?.createdAt;
    const lastOf = (type: string) => own.filter((e) => e.type === type).at(-1)?.createdAt;
    const seal = firstOf('seal_broken');
    if (seal) timeline.push({ kind: 'sealBroken', at: seal });
    const end = firstOf('read_to_end');
    if (end) timeline.push({ kind: 'readToEnd', at: end });
    const seenHere = new Set(
      own.filter((e) => e.type === 'photo_viewed').map((e) => photoIndex(e.value)),
    );
    seenHere.delete(null);
    const lastPhoto = lastOf('photo_viewed');
    if (lastPhoto && seenHere.size > 0)
      timeline.push({
        kind: 'photos',
        at: lastPhoto,
        seen: seenHere.size,
        total: Math.max(input.photoCount, seenHere.size),
      });
    const audio = own.filter((e) => e.type === 'audio_played');
    if (audio.length)
      timeline.push({ kind: 'audio', at: audio[0]!.createdAt, times: audio.length });
    const video = own.filter((e) => e.type === 'video_played');
    if (video.length)
      timeline.push({ kind: 'video', at: video[0]!.createdAt, times: video.length });
    const surprise = firstOf('surprise_opened');
    if (surprise) timeline.push({ kind: 'surprise', at: surprise });
  }
  for (const reaction of input.reactions) {
    timeline.push({ kind: 'reaction', at: reaction.createdAt, reaction: reaction.reaction });
  }
  for (const view of views.slice(1)) timeline.push({ kind: 'reopened', at: view.openedAt });
  timeline.sort((a, b) => a.at.localeCompare(b.at));

  return {
    openCount: views.length,
    seconds: total > 0 ? total : null,
    photosSeen: photos.size,
    photoCount: input.photoCount,
    audioPlays,
    videoPlays,
    readToEnd,
    stages,
    timeline,
  };
}

/** Measured seconds from a letter's stage_time events (D5 "O‘qish"). */
export function measuredSeconds(values: unknown[]): number | null {
  let total = 0;
  for (const value of values) total += stageTime(value)?.seconds ?? 0;
  return total > 0 ? total : null;
}

/** "6:12" for 372 seconds; "1:02:05" past an hour. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

// ── Archive overview (D1) ────────────────────────────────────────────────────

interface RecentBase {
  at: string;
  letterId: string;
  title: string | null;
  recipientName: string | null;
}

export type RecentEvent =
  | (RecentBase & { kind: 'opened'; reaction: string | null })
  | (RecentBase & { kind: 'replied'; reaction: string; message: string | null })
  | (RecentBase & { kind: 'delivered'; opened: boolean });

export interface ArchiveOverview {
  next: LetterListItem | null;
  recent: RecentEvent[];
  waitingDraft: LetterListItem | null;
  shelf: LetterListItem[];
  total: number;
}

/** The latest reply with words in it (D5's card). */
export interface LatestReply {
  letterId: string;
  recipientName: string | null;
  reaction: string;
  message: string;
  at: string;
}
