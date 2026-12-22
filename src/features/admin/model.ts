import { z } from 'zod';
import { letterState, type LetterState } from '@/features/dashboard/model';
import type { Database } from '@/types/database';

/**
 * The admin panel's view of Maktora: accounts and letters as counts, dates and
 * states. Never a letter's title, words, recipient, question, files or
 * replies ("Biz xatlaringizni o‘qimaymiz"); the database functions behind
 * these shapes do not return them either (migration 20261225100000).
 * Pure: no database, no clock of its own.
 */

export const ADMIN_PAGE_SIZE = 20;
export const OVERVIEW_DAYS = 30;

// ── Overview ─────────────────────────────────────────────────────────────────

const count = z.number().int().nonnegative();

export const overviewSchema = z.object({
  accounts: count,
  accountsWeek: count,
  blocked: count,
  drafts: count,
  sealed: count,
  sealedWeek: count,
  scheduled: count,
  opened: count,
  openedWeek: count,
  replies: count,
  mediaBytes: count,
  /** One entry per day, oldest first, today last. */
  daily: z.array(z.object({ day: z.string(), accounts: count, sealed: count, opened: count })),
  /** Emails and bot messages of the last 7 days, by outcome. */
  messages: z.array(
    z.object({
      channel: z.enum(['email', 'telegram']),
      status: z.enum(['sent', 'not_sent', 'failed']),
      count,
    }),
  ),
});

export type AdminOverview = z.infer<typeof overviewSchema>;
export type DailySeries = 'accounts' | 'sealed' | 'opened';

/** Sent and unsent messages per channel, for the overview's table. */
export function messageTotals(messages: AdminOverview['messages']) {
  return (['email', 'telegram'] as const).map((channel) => {
    const of = (status: string) =>
      messages
        .filter((m) => m.channel === channel && m.status === status)
        .reduce((sum, m) => sum + m.count, 0);
    return { channel, sent: of('sent'), notSent: of('not_sent'), failed: of('failed') };
  });
}

/** What this server is set up for: yes or no, never a value. */
export interface SystemStatus {
  email: boolean;
  telegram: boolean;
  jobs: boolean;
  links: boolean;
  locks: boolean;
  testSite: boolean;
}

// ── Accounts ─────────────────────────────────────────────────────────────────

type AccountRow = Database['public']['Functions']['admin_accounts']['Returns'][number];

/** The generated types do not know which columns can be null. */
type Nullable<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };

export type AccountRecord = Nullable<
  AccountRow,
  | 'email'
  | 'display_name'
  | 'last_sign_in_at'
  | 'banned_until'
  | 'plan_id'
  | 'plan_until'
  | 'plan_provider'
>;

export const ADMIN_PLANS = ['maktubdosh', 'atelier'] as const;
export type AdminPlan = (typeof ADMIN_PLANS)[number];

/** How long a plan given from the panel lasts; `null` = until it is ended. */
export const PLAN_MONTHS = [1, 3, 12, null] as const;
export type PlanMonths = (typeof PLAN_MONTHS)[number];

/** Marks subscriptions given here, so a paid one is never touched. */
export const ADMIN_PROVIDER = 'admin';

export interface AdminAccount {
  id: string;
  name: string | null;
  /** Null for a Telegram account without an email. */
  email: string | null;
  locale: string;
  joinedAt: string;
  lastSignInAt: string | null;
  blocked: boolean;
  telegram: boolean;
  twoStep: boolean;
  drafts: number;
  sealed: number;
  opened: number;
  mediaBytes: number;
  plan: { id: AdminPlan; until: string | null; fromPanel: boolean } | null;
  unusedLetters: number;
}

export function toAdminAccount(
  row: AccountRecord,
  now: Date,
  shownEmail: (email: string | null) => string | null,
): AdminAccount {
  const plan = ADMIN_PLANS.find((id) => id === row.plan_id);
  return {
    id: row.id,
    name: row.display_name,
    email: shownEmail(row.email),
    locale: row.locale,
    joinedAt: row.created_at,
    lastSignInAt: row.last_sign_in_at,
    blocked: row.banned_until !== null && new Date(row.banned_until).getTime() > now.getTime(),
    telegram: row.has_telegram,
    twoStep: row.two_step,
    drafts: row.drafts,
    sealed: row.sealed,
    opened: row.opened,
    mediaBytes: row.media_bytes,
    plan: plan
      ? { id: plan, until: row.plan_until, fromPanel: row.plan_provider === ADMIN_PROVIDER }
      : null,
    unusedLetters: row.unused_credits,
  };
}

/** The end of a plan given now for `months` calendar months. */
export function planEnd(months: PlanMonths, now: Date): string | null {
  if (months === null) return null;
  const end = new Date(now);
  end.setUTCMonth(end.getUTCMonth() + months);
  // 31 January + 1 month is the last day of February, not 3 March.
  if (end.getUTCDate() !== now.getUTCDate()) end.setUTCDate(0);
  return end.toISOString();
}

// ── Letters ──────────────────────────────────────────────────────────────────

type LetterRow = Database['public']['Functions']['admin_letters']['Returns'][number];

export type LetterRecord = Nullable<
  LetterRow,
  | 'owner_name'
  | 'owner_email'
  | 'published_at'
  | 'scheduled_at'
  | 'expires_at'
  | 'first_opened_at'
  | 'closed_by_admin_at'
>;

export const LETTER_FILTERS = ['all', 'sealed', 'opened', 'closed'] as const;
export type LetterFilter = (typeof LETTER_FILTERS)[number];

export function parseLetterFilter(value: unknown): LetterFilter {
  return LETTER_FILTERS.find((f) => f === value) ?? 'all';
}

export interface AdminLetter {
  id: string;
  ownerId: string;
  ownerName: string | null;
  ownerEmail: string | null;
  state: LetterState;
  createdAt: string;
  sealedAt: string | null;
  opensAt: string | null;
  openedAt: string | null;
  /** Maktora closed the link; the sender cannot make a new one. */
  closed: boolean;
  locked: boolean;
  files: number;
}

export function toAdminLetter(
  row: LetterRecord,
  now: Date,
  shownEmail: (email: string | null) => string | null,
): AdminLetter {
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    ownerEmail: shownEmail(row.owner_email),
    state: letterState(
      {
        status: row.status,
        scheduledAt: row.scheduled_at,
        firstOpenedAt: row.first_opened_at,
        expiresAt: row.expires_at,
      },
      now,
    ),
    createdAt: row.created_at,
    sealedAt: row.published_at,
    opensAt: row.scheduled_at,
    openedAt: row.first_opened_at,
    closed: row.closed_by_admin_at !== null,
    locked: row.lock_type !== 'none',
    files: row.media_count,
  };
}

/** A short name for a letter, since its title is not shown: the start of its id. */
export function shortId(id: string): string {
  return id.slice(0, 8);
}

/**
 * The token in a reported link ("https://…/letter/<token>", with or without
 * /en, or the bare token), or null.
 */
export function tokenFromLink(text: unknown): string | null {
  if (typeof text !== 'string' || text.length > 2048) return null;
  const match = /(?:^|\/letter\/)([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/u.exec(text.trim());
  return match?.[1] ?? null;
}

// ── Pages and search ─────────────────────────────────────────────────────────

export interface AdminPage<T> {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
}

export function toPage<T>(items: T[], total: number, page: number): AdminPage<T> {
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)) };
}

/** The search is matched as plain text by the database, so an address keeps its "_" and "%". */
export function cleanAccountSearch(value: unknown): string {
  return typeof value === 'string'
    ? value.normalize('NFC').replace(/\s+/gu, ' ').trim().slice(0, 100)
    : '';
}

// ── Log ──────────────────────────────────────────────────────────────────────

export const ADMIN_ACTIONS = [
  'block_account',
  'unblock_account',
  'grant_letter',
  'set_plan',
  'end_plan',
  'close_letter',
  'allow_letter',
] as const;
export type AdminActionKind = (typeof ADMIN_ACTIONS)[number];

export interface AdminLogEntry {
  id: string;
  action: AdminActionKind;
  at: string;
  targetUser: string | null;
  targetLetter: string | null;
  plan: AdminPlan | null;
}

export function isAdminAction(value: string): value is AdminActionKind {
  return (ADMIN_ACTIONS as readonly string[]).includes(value);
}
