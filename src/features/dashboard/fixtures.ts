import { resolveTheme } from '@/features/letters/theme';
import type { LetterOccasion } from '@/features/letters/occasions';
import type { ReactionKey } from '@/features/recipient/model';
import type { AccountSettings } from '@/features/profiles/settings';
import type { LetterDetail } from './server/queries';
import {
  PAGE_SIZE,
  summarizeActivity,
  type ArchiveOverview,
  type LatestReply,
  type LetterCounts,
  type LetterListItem,
  type LetterPage,
  type LetterState,
  type LetterTab,
  type RecentEvent,
} from './model';

/**
 * DEVELOPMENT FIXTURE — the desk filled with made-up letters, for the
 * /dev/dashboard pages (design review and end-to-end tests without a
 * Supabase project). Never used by the real dashboard, which reads only the
 * signed-in user's own rows (server/queries.ts).
 *
 * The list helpers below mirror the database filters in server/queries.ts
 * (applyTab, ordering) over plain arrays.
 */

export interface FixtureLetter extends LetterListItem {
  templateSlug: string;
  expiresAt: string | null;
  revokedAt: string | null;
  notifyOnOpen: boolean;
}

export interface FixtureDesk {
  now: string;
  letters: FixtureLetter[];
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ZONE = 'Asia/Tashkent';

interface Seed {
  id: string;
  title: { uz: string | null; en: string | null };
  recipientName: string | null;
  occasion: LetterOccasion | null;
  template: string;
  state: LetterState;
  step?: number;
  updated: number;
  published?: number;
  scheduled?: number;
  opened?: number;
  revoked?: number;
  archived?: boolean;
  lock?: LetterListItem['lock'];
  channel?: LetterListItem['deliveryChannel'];
  reaction?: ReactionKey;
  replied?: boolean;
  readToEnd?: boolean;
  readSeconds?: number;
}

/** Offsets in ms from "now": negative is the past. */
const SEEDS: Seed[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    title: { uz: 'Bugun seni o‘ylab uyg‘ondim', en: 'I woke up thinking of you today' },
    recipientName: 'Leyla',
    occasion: 'birthday',
    template: 'atirgul-albomi',
    state: 'draft',
    step: 3,
    updated: -2 * HOUR,
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    title: { uz: null, en: null },
    recipientName: 'Dadam',
    occasion: 'thanks',
    template: 'zigir-maktub',
    state: 'draft',
    step: 6,
    updated: -3 * DAY,
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    title: { uz: 'Bir yil oldin, xuddi shu kuni', en: 'A year ago, on this very day' },
    recipientName: 'Leyla',
    occasion: 'anniversary',
    template: 'oq-ahd',
    state: 'scheduled',
    updated: -DAY,
    published: -DAY,
    scheduled: 2 * DAY + 5 * HOUR,
    lock: 'password',
    channel: 'email',
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    title: { uz: 'Diplomingiz bilan, ukajon', en: 'Congratulations, little brother' },
    recipientName: 'Jasur',
    occasion: 'arrival',
    template: 'ilk-qor',
    state: 'scheduled',
    updated: -4 * DAY,
    published: -4 * DAY,
    scheduled: 12 * DAY,
    lock: 'question',
  },
  {
    id: '10000000-0000-4000-8000-000000000005',
    title: { uz: 'Hammasi uchun rahmat, onajon', en: 'Thank you for everything, Mum' },
    recipientName: 'Onam',
    occasion: 'thanks',
    template: 'zigir-maktub',
    state: 'opened',
    updated: -6 * DAY,
    published: -6 * DAY,
    opened: -5 * DAY,
    reaction: 'tearful',
    replied: true,
    readToEnd: true,
    readSeconds: 372,
  },
  {
    id: '10000000-0000-4000-8000-000000000006',
    title: { uz: 'Uzoqda bo‘lsang ham', en: 'Even though you are far away' },
    recipientName: 'Malika',
    occasion: 'distance',
    template: 'nokturn',
    state: 'opened',
    updated: -2 * DAY,
    published: -2 * DAY,
    opened: -DAY,
    readToEnd: false,
    readSeconds: 95,
  },
  {
    id: '10000000-0000-4000-8000-000000000007',
    title: { uz: 'Shunchaki, seni eslab', en: 'Just because I thought of you' },
    recipientName: 'Aziz',
    occasion: 'just',
    template: 'oq-ahd',
    state: 'delivered',
    updated: -2 * DAY,
    published: -2 * DAY,
  },
  {
    id: '10000000-0000-4000-8000-000000000008',
    title: { uz: 'Kechir meni', en: 'Forgive me' },
    recipientName: 'Kamola',
    occasion: 'apology',
    template: 'tun-ahdi',
    state: 'revoked',
    updated: -18 * DAY,
    published: -20 * DAY,
    revoked: -18 * DAY,
  },
  {
    id: '10000000-0000-4000-8000-000000000009',
    title: { uz: 'O‘ttiz yoshing muborak', en: 'Happy thirtieth' },
    recipientName: 'Bobur',
    occasion: 'birthday',
    template: 'katta-dasturxon',
    state: 'opened',
    updated: -60 * DAY,
    published: -62 * DAY,
    opened: -60 * DAY,
    archived: true,
    reaction: 'smiling',
    readToEnd: true,
    readSeconds: 214,
  },
];

export const FIXTURE_OPENED_ID = SEEDS[4]!.id;

export function fixtureDesk(locale: 'uz' | 'en', nowDate = new Date()): FixtureDesk {
  const now = nowDate.getTime();
  const at = (offset: number | undefined) =>
    offset === undefined ? null : new Date(now + offset).toISOString();
  const letters = SEEDS.map((s): FixtureLetter => {
    const theme = resolveTheme(s.template, {}, s.recipientName);
    return {
      id: s.id,
      title: s.title[locale],
      recipientName: s.recipientName,
      occasion: s.occasion,
      occasionCustom: null,
      state: s.state,
      currentStep: s.step ?? 9,
      scheduledAt: at(s.scheduled),
      revealTimeZone: ZONE,
      publishedAt: at(s.published),
      firstOpenedAt: at(s.opened),
      updatedAt: at(s.updated)!,
      archived: s.archived ?? false,
      lock: s.lock ?? 'none',
      deliveryChannel: s.channel ?? 'link',
      deliveredAt: s.channel === 'email' && s.state !== 'scheduled' ? at(s.published) : null,
      look: {
        paper: theme.colors.paper,
        liner: theme.colors.liner,
        seal: theme.colors.seal,
        monogram: theme.monogram,
      },
      reaction: s.reaction ?? null,
      replied: s.replied ?? false,
      readToEnd: s.state === 'opened' ? (s.readToEnd ?? false) : null,
      readSeconds: s.readSeconds ?? null,
      templateSlug: s.template,
      expiresAt: null,
      revokedAt: at(s.revoked),
      notifyOnOpen: true,
    };
  });
  return { now: new Date(now).toISOString(), letters };
}

// ── Lists, as server/queries.ts filters and orders them ─────────────────────

function inTab(letter: LetterListItem, tab: LetterTab): boolean {
  if (tab === 'archived') return letter.archived;
  if (letter.archived) return false;
  switch (tab) {
    case 'drafts':
      return letter.state === 'draft';
    case 'scheduled':
      return letter.state === 'scheduled';
    case 'sealed':
      return letter.state !== 'draft';
    case 'opened':
      return letter.firstOpenedAt !== null;
    case 'all':
      return true;
  }
}

function sortFor(tab: LetterTab): (a: LetterListItem, b: LetterListItem) => number {
  if (tab === 'scheduled')
    return (a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? '');
  if (tab === 'opened')
    return (a, b) => (b.firstOpenedAt ?? '').localeCompare(a.firstOpenedAt ?? '');
  return (a, b) => b.updatedAt.localeCompare(a.updatedAt);
}

export function fixtureCounts(letters: LetterListItem[]): LetterCounts {
  const count = (tab: LetterTab) => letters.filter((l) => inTab(l, tab)).length;
  return {
    all: count('all'),
    drafts: count('drafts'),
    scheduled: count('scheduled'),
    sealed: count('sealed'),
    opened: count('opened'),
    archived: count('archived'),
  };
}

export function fixturePage(
  letters: LetterListItem[],
  tab: LetterTab,
  q: string,
  page: number,
): LetterPage {
  const needle = q.toLocaleLowerCase();
  const matching = letters
    .filter((l) => inTab(l, tab))
    .filter(
      (l) =>
        !needle ||
        [l.title, l.recipientName, l.occasionCustom].some((v) =>
          v?.toLocaleLowerCase().includes(needle),
        ),
    )
    .sort(sortFor(tab));
  const pageCount = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  return {
    items: matching.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
    total: matching.length,
    page: current,
    pageCount,
  };
}

export function fixtureOverview(letters: LetterListItem[]): ArchiveOverview {
  const live = letters.filter((l) => !l.archived);
  const byUpdated = [...live].sort(sortFor('all'));
  const recent: RecentEvent[] = [
    ...letters
      .filter((l) => l.firstOpenedAt)
      .map((l): RecentEvent => ({
        kind: 'opened',
        at: l.firstOpenedAt!,
        letterId: l.id,
        title: l.title,
        recipientName: l.recipientName,
        reaction: l.reaction,
      })),
    ...letters
      .filter((l) => l.replied && l.reaction && l.firstOpenedAt)
      .map((l): RecentEvent => ({
        kind: 'replied',
        at: new Date(new Date(l.firstOpenedAt!).getTime() + HOUR).toISOString(),
        letterId: l.id,
        title: l.title,
        recipientName: l.recipientName,
        reaction: l.reaction!,
        message: null,
      })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);
  return {
    next: [...live].filter((l) => l.state === 'scheduled').sort(sortFor('scheduled'))[0] ?? null,
    recent,
    waitingDraft: byUpdated.find((l) => l.state === 'draft') ?? null,
    shelf: byUpdated.slice(0, 8),
    total: live.length,
  };
}

export function fixtureLatestReply(
  letters: LetterListItem[],
  locale: 'uz' | 'en',
): LatestReply | null {
  const letter = letters.find((l) => l.replied && l.reaction && l.firstOpenedAt && !l.archived);
  if (!letter) return null;
  return {
    letterId: letter.id,
    recipientName: letter.recipientName,
    reaction: letter.reaction!,
    message: REPLY[locale],
    at: new Date(new Date(letter.firstOpenedAt!).getTime() + HOUR).toISOString(),
  };
}

const REPLY = {
  uz: 'O‘qib yig‘lab yubordim. Rahmat, bolam. Kechqurun qo‘ng‘iroq qil.',
  en: 'I cried reading it. Thank you, my dear. Call me tonight.',
};

/** D6 for one fixture letter: a first visit moment by moment, a reply, one return. */
export function fixtureDetail(letter: FixtureLetter, locale: 'uz' | 'en'): LetterDetail {
  const opened = letter.firstOpenedAt ? new Date(letter.firstOpenedAt).getTime() : null;
  const t = (minutes: number) => new Date(opened! + minutes * 60_000).toISOString();
  const views = opened
    ? [
        { id: 'v1', openedAt: t(0) },
        { id: 'v2', openedAt: t(26 * 60) },
      ]
    : [];
  const events = opened
    ? [
        { viewId: 'v1', type: 'seal_broken', value: null, createdAt: t(1) },
        ...[0, 1, 2].map((index) => ({
          viewId: 'v1',
          type: 'photo_viewed',
          value: { index },
          createdAt: t(2 + index),
        })),
        { viewId: 'v1', type: 'audio_played', value: null, createdAt: t(4) },
        { viewId: 'v1', type: 'surprise_opened', value: null, createdAt: t(5) },
        ...(letter.readToEnd
          ? [{ viewId: 'v1', type: 'read_to_end', value: null, createdAt: t(6) }]
          : []),
        {
          viewId: 'v1',
          type: 'stage_time',
          value: { stage: 'message', seconds: 188 },
          createdAt: t(3),
        },
        {
          viewId: 'v1',
          type: 'stage_time',
          value: { stage: 'gallery', seconds: 96 },
          createdAt: t(4),
        },
        {
          viewId: 'v1',
          type: 'stage_time',
          value: { stage: 'voice', seconds: 42 },
          createdAt: t(5),
        },
        {
          viewId: 'v1',
          type: 'stage_time',
          value: { stage: 'signature', seconds: 46 },
          createdAt: t(6),
        },
      ]
    : [];
  const replies =
    letter.replied && letter.reaction && opened
      ? [{ reaction: letter.reaction, message: REPLY[locale], at: t(9) }]
      : [];
  return {
    item: letter,
    templateSlug: letter.templateSlug,
    expiresAt: letter.expiresAt,
    revokedAt: letter.revokedAt,
    notifyOnOpen: letter.notifyOnOpen,
    activity: summarizeActivity({
      views,
      events,
      reactions: replies.map((r) => ({
        reaction: r.reaction,
        message: r.message,
        createdAt: r.at,
      })),
      photoCount: opened ? 4 : 0,
    }),
    replies,
  };
}

export function fixtureSettings(): AccountSettings {
  return {
    displayName: 'Rustam Karimov',
    email: 'rustam@example.com',
    signatureStyle: 'serif',
    notifyOnOpen: true,
    notifyOnReaction: true,
    notifyBeforeReveal: false,
    analyticsLevel: 'full',
    retentionPolicy: 'never',
    twoStep: false,
    notifyChannel: 'email',
    telegram: {
      available: true,
      linked: false,
      name: null,
      messagesAllowed: true,
      botUrl: 'https://t.me/maktora_bot',
    },
  };
}
