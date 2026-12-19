import 'server-only';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { safeTimeZone } from '@/lib/utils/time';
import { isLetterOccasion, type LetterOccasion } from '@/features/letters/occasions';
import { parseThemeOverrides, resolveTheme } from '@/features/letters/theme';
import { REACTIONS, type ReactionKey } from '@/features/recipient/model';
import {
  PAGE_SIZE,
  letterState,
  measuredSeconds,
  summarizeActivity,
  type ArchiveOverview,
  type LatestReply,
  type LetterActivity,
  type LetterCounts,
  type LetterListItem,
  type LetterPage,
  type LetterTab,
  type RecentEvent,
} from '../model';

/**
 * Everything the dashboard reads, as the signed-in user: Row Level Security
 * returns only their own letters, so a letter that is not theirs and one that
 * does not exist look the same (null / absent). Never the service role here.
 */

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const LIST_COLUMNS =
  'id, status, current_step, title, occasion, occasion_custom, recipient_name, scheduled_at, ' +
  'reveal_timezone, expires_at, first_opened_at, published_at, archived_at, updated_at, ' +
  'lock_type, delivery_channel, delivered_at, theme_overrides, templates(slug)';

interface ListRow {
  id: string;
  status: 'draft' | 'published' | 'revoked';
  current_step: number;
  title: string | null;
  occasion: string | null;
  occasion_custom: string | null;
  recipient_name: string | null;
  scheduled_at: string | null;
  reveal_timezone: string | null;
  expires_at: string | null;
  first_opened_at: string | null;
  published_at: string | null;
  archived_at: string | null;
  updated_at: string;
  lock_type: 'none' | 'password' | 'question';
  delivery_channel: string;
  delivered_at: string | null;
  theme_overrides: unknown;
  templates: { slug: string } | null;
}

const isReaction = (value: string): value is ReactionKey =>
  (REACTIONS as readonly string[]).includes(value);

function toItem(
  row: ListRow,
  now: Date,
  extra: {
    reaction?: ReactionKey | null;
    replied?: boolean;
    readToEnd?: boolean | null;
    readSeconds?: number | null;
  } = {},
): LetterListItem {
  const theme = resolveTheme(
    row.templates?.slug,
    parseThemeOverrides(row.theme_overrides),
    row.recipient_name,
  );
  return {
    id: row.id,
    title: row.title?.trim() || null,
    recipientName: row.recipient_name?.trim() || null,
    occasion: isLetterOccasion(row.occasion) ? (row.occasion as LetterOccasion) : null,
    occasionCustom: row.occasion_custom,
    state: letterState(
      {
        status: row.status,
        scheduledAt: row.scheduled_at,
        firstOpenedAt: row.first_opened_at,
        expiresAt: row.expires_at,
      },
      now,
    ),
    currentStep: row.current_step,
    scheduledAt: row.scheduled_at,
    revealTimeZone: safeTimeZone(row.reveal_timezone),
    publishedAt: row.published_at,
    firstOpenedAt: row.first_opened_at,
    updatedAt: row.updated_at,
    archived: row.archived_at !== null,
    lock: row.lock_type,
    deliveryChannel: row.delivery_channel === 'email' ? 'email' : 'link',
    deliveredAt: row.delivered_at,
    look: {
      paper: theme.colors.paper,
      liner: theme.colors.liner,
      seal: theme.colors.seal,
      monogram: theme.monogram,
    },
    reaction: extra.reaction ?? null,
    replied: extra.replied ?? false,
    readToEnd: extra.readToEnd ?? null,
    readSeconds: extra.readSeconds ?? null,
  };
}

/** Narrows a letters query to one tab. `now` decides what is still "scheduled". */
function applyTab<Q extends Filterable>(query: Q, tab: LetterTab, now: Date): Q {
  const iso = now.toISOString();
  switch (tab) {
    case 'archived':
      return query.not('archived_at', 'is', null);
    case 'drafts':
      return query.is('archived_at', null).eq('status', 'draft');
    case 'scheduled':
      return query
        .is('archived_at', null)
        .eq('status', 'published')
        .is('first_opened_at', null)
        .gt('scheduled_at', iso);
    case 'sealed':
      return query.is('archived_at', null).in('status', ['published', 'revoked']);
    case 'opened':
      return query.is('archived_at', null).not('first_opened_at', 'is', null);
    case 'all':
      return query.is('archived_at', null);
  }
}

/** The part of PostgREST's filter builder used above (each call returns the builder). */
interface Filterable {
  is(column: 'archived_at' | 'first_opened_at', value: null): this;
  not(column: 'archived_at' | 'first_opened_at', operator: 'is', value: null): this;
  eq(column: 'status', value: 'draft' | 'published'): this;
  gt(column: 'scheduled_at', value: string): this;
  in(column: 'status', values: ('published' | 'revoked')[]): this;
}

/** Search across title, recipient and occasion; `occasionKeys` are the occasions whose names match. */
function searchFilter(q: string, occasionKeys: string[]): string {
  const like = `"*${q}*"`;
  const parts = [
    `title.ilike.${like}`,
    `recipient_name.ilike.${like}`,
    `occasion_custom.ilike.${like}`,
  ];
  if (occasionKeys.length > 0) parts.push(`occasion.in.(${occasionKeys.join(',')})`);
  return parts.join(',');
}

export async function getLetterCounts(now = new Date()): Promise<LetterCounts> {
  const supabase = await createSupabaseServerClient();
  const count = async (tab: LetterTab) => {
    const { count: n, error } = await applyTab(
      supabase.from('letters').select('id', { count: 'exact', head: true }),
      tab,
      now,
    );
    if (error) throw new Error('Could not count letters.');
    return n ?? 0;
  };
  const [all, drafts, scheduled, sealed, opened, archived] = await Promise.all([
    count('all'),
    count('drafts'),
    count('scheduled'),
    count('sealed'),
    count('opened'),
    count('archived'),
  ]);
  return { all, drafts, scheduled, sealed, opened, archived };
}

async function decorate(
  supabase: Client,
  rows: ListRow[],
  now: Date,
  withReading: boolean,
): Promise<LetterListItem[]> {
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return [];
  const [reactions, readEvents] = await Promise.all([
    supabase
      .from('letter_reactions')
      .select('letter_id, reaction_type, message, created_at')
      .in('letter_id', ids)
      .order('created_at', { ascending: false }),
    withReading
      ? supabase
          .from('letter_events')
          .select('letter_id, type, value')
          .in('letter_id', ids)
          .in('type', ['read_to_end', 'stage_time'])
          .limit(5000)
      : Promise.resolve({
          data: [] as { letter_id: string; type: string; value: unknown }[],
          error: null,
        }),
  ]);
  if (reactions.error || readEvents.error) throw new Error('Could not load letter activity.');

  const latest = new Map<string, { reaction: ReactionKey | null; replied: boolean }>();
  for (const r of reactions.data) {
    const seen = latest.get(r.letter_id);
    const wrote = Boolean(r.message?.trim());
    if (!seen) {
      latest.set(r.letter_id, {
        reaction: isReaction(r.reaction_type) ? r.reaction_type : null,
        replied: wrote,
      });
    } else if (wrote) seen.replied = true;
  }
  const read = new Set(
    readEvents.data.filter((e) => e.type === 'read_to_end').map((e) => e.letter_id),
  );
  const timed = new Map<string, unknown[]>();
  for (const e of readEvents.data) {
    if (e.type === 'stage_time')
      timed.set(e.letter_id, [...(timed.get(e.letter_id) ?? []), e.value]);
  }

  return rows.map((row) =>
    toItem(row, now, {
      reaction: latest.get(row.id)?.reaction ?? null,
      replied: latest.get(row.id)?.replied ?? false,
      readToEnd: withReading && row.first_opened_at ? read.has(row.id) : null,
      readSeconds: withReading ? measuredSeconds(timed.get(row.id) ?? []) : null,
    }),
  );
}

export async function listLetters(input: {
  tab: LetterTab;
  q: string;
  occasionKeys: string[];
  page: number;
  now?: Date;
}): Promise<LetterPage> {
  const now = input.now ?? new Date();
  const supabase = await createSupabaseServerClient();
  const from = (input.page - 1) * PAGE_SIZE;

  let query = applyTab(
    supabase.from('letters').select(LIST_COLUMNS, { count: 'exact' }),
    input.tab,
    now,
  );
  if (input.q) query = query.or(searchFilter(input.q, input.occasionKeys));
  query =
    input.tab === 'scheduled'
      ? query.order('scheduled_at', { ascending: true })
      : input.tab === 'opened'
        ? query.order('first_opened_at', { ascending: false })
        : query.order('updated_at', { ascending: false });

  const { data, count, error } = await query
    .order('id')
    .range(from, from + PAGE_SIZE - 1)
    .returns<ListRow[]>();
  if (error) throw new Error('Could not load letters.');

  const total = count ?? 0;
  return {
    items: await decorate(supabase, data, now, input.tab === 'opened' || input.tab === 'all'),
    total,
    page: input.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

/** D1: the next opening, recent events, the draft waiting, the shelf. */
export async function getArchiveOverview(now = new Date()): Promise<ArchiveOverview> {
  const supabase = await createSupabaseServerClient();
  const iso = now.toISOString();
  const [next, draft, shelf, opened, replies, delivered, total] = await Promise.all([
    supabase
      .from('letters')
      .select(LIST_COLUMNS)
      .is('archived_at', null)
      .eq('status', 'published')
      .is('first_opened_at', null)
      .gt('scheduled_at', iso)
      .order('scheduled_at')
      .limit(1)
      .returns<ListRow[]>(),
    supabase
      .from('letters')
      .select(LIST_COLUMNS)
      .is('archived_at', null)
      .eq('status', 'draft')
      .order('updated_at', { ascending: false })
      .limit(1)
      .returns<ListRow[]>(),
    supabase
      .from('letters')
      .select(LIST_COLUMNS)
      .is('archived_at', null)
      .order('updated_at', { ascending: false })
      .limit(8)
      .returns<ListRow[]>(),
    supabase
      .from('letters')
      .select('id, title, recipient_name, first_opened_at')
      .not('first_opened_at', 'is', null)
      .order('first_opened_at', { ascending: false })
      .limit(5),
    supabase
      .from('letter_reactions')
      .select('letter_id, reaction_type, message, created_at, letters(title, recipient_name)')
      .order('created_at', { ascending: false })
      .limit(5)
      .returns<
        {
          letter_id: string;
          reaction_type: string;
          message: string | null;
          created_at: string;
          letters: { title: string | null; recipient_name: string | null } | null;
        }[]
      >(),
    supabase
      .from('letters')
      .select('id, title, recipient_name, delivered_at, first_opened_at')
      .not('delivered_at', 'is', null)
      .order('delivered_at', { ascending: false })
      .limit(5),
    supabase.from('letters').select('id', { count: 'exact', head: true }).is('archived_at', null),
  ]);
  for (const r of [next, draft, shelf, opened, replies, delivered, total]) {
    if (r.error) throw new Error('Could not load the archive.');
  }

  // A reaction left on the same visit is told with the opening, not twice.
  const firstReaction = new Map<string, string>();
  for (const r of [...(replies.data ?? [])].reverse()) {
    if (!firstReaction.has(r.letter_id)) firstReaction.set(r.letter_id, r.reaction_type);
  }
  const recent: RecentEvent[] = [
    ...(opened.data ?? []).map((l): RecentEvent => ({
      kind: 'opened',
      at: l.first_opened_at!,
      letterId: l.id,
      title: l.title,
      recipientName: l.recipient_name,
      reaction: firstReaction.get(l.id) ?? null,
    })),
    ...(replies.data ?? [])
      .filter((r) => Boolean(r.message?.trim()))
      .map((r): RecentEvent => ({
        kind: 'replied',
        at: r.created_at,
        letterId: r.letter_id,
        title: r.letters?.title ?? null,
        recipientName: r.letters?.recipient_name ?? null,
        reaction: r.reaction_type,
        message: r.message?.trim() ?? null,
      })),
    ...(delivered.data ?? []).map((l): RecentEvent => ({
      kind: 'delivered',
      at: l.delivered_at!,
      letterId: l.id,
      title: l.title,
      recipientName: l.recipient_name,
      opened: l.first_opened_at !== null,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);

  const shelfItems = await decorate(supabase, shelf.data ?? [], now, false);
  return {
    next: next.data?.[0] ? toItem(next.data[0], now) : null,
    waitingDraft: draft.data?.[0] ? toItem(draft.data[0], now) : null,
    shelf: shelfItems,
    recent,
    total: total.count ?? 0,
  };
}

/** D5: the most recent reply that has words in it. */
export async function getLatestReply(): Promise<LatestReply | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('letter_reactions')
    .select(
      'letter_id, reaction_type, message, created_at, letters!inner(recipient_name, archived_at)',
    )
    .not('message', 'is', null)
    .is('letters.archived_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .returns<
      {
        letter_id: string;
        reaction_type: string;
        message: string | null;
        created_at: string;
        letters: { recipient_name: string | null } | null;
      }[]
    >();
  if (error) throw new Error('Could not load replies.');
  const row = data[0];
  if (!row?.message?.trim()) return null;
  return {
    letterId: row.letter_id,
    recipientName: row.letters?.recipient_name ?? null,
    reaction: row.reaction_type,
    message: row.message.trim(),
    at: row.created_at,
  };
}

export interface LetterDetail {
  item: LetterListItem;
  templateSlug: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  notifyOnOpen: boolean;
  activity: LetterActivity;
  replies: { reaction: string; message: string | null; at: string }[];
}

/** D6: one letter with what its recipient did. Null if it is not the user's. */
export async function getLetterDetail(
  letterId: string,
  now = new Date(),
): Promise<LetterDetail | null> {
  const supabase = await createSupabaseServerClient();
  const { data: row, error } = await supabase
    .from('letters')
    .select(`${LIST_COLUMNS}, revoked_at, notify_on_open`)
    .eq('id', letterId)
    .maybeSingle<ListRow & { revoked_at: string | null; notify_on_open: boolean }>();
  if (error) throw new Error('Could not load the letter.');
  if (!row) return null;

  const [views, events, reactions, photos] = await Promise.all([
    supabase
      .from('letter_views')
      .select('id, opened_at')
      .eq('letter_id', letterId)
      .order('opened_at')
      .limit(500),
    supabase
      .from('letter_events')
      .select('view_id, type, value, created_at')
      .eq('letter_id', letterId)
      .order('created_at')
      .limit(5000),
    supabase
      .from('letter_reactions')
      .select('reaction_type, message, created_at')
      .eq('letter_id', letterId)
      .order('created_at'),
    supabase
      .from('letter_media')
      .select('id', { count: 'exact', head: true })
      .eq('letter_id', letterId)
      .eq('media_type', 'photo')
      .eq('status', 'ready'),
  ]);
  if (views.error || events.error || reactions.error || photos.error)
    throw new Error('Could not load the letter.');

  const activity = summarizeActivity({
    views: views.data.map((v) => ({ id: v.id, openedAt: v.opened_at })),
    events: events.data.map((e) => ({
      viewId: e.view_id,
      type: e.type,
      value: e.value,
      createdAt: e.created_at,
    })),
    reactions: reactions.data.map((r) => ({
      reaction: r.reaction_type,
      message: r.message,
      createdAt: r.created_at,
    })),
    photoCount: photos.count ?? 0,
  });

  const last = reactions.data.at(-1);
  return {
    item: toItem(row, now, {
      reaction: last && isReaction(last.reaction_type) ? last.reaction_type : null,
      replied: reactions.data.some((r) => Boolean(r.message?.trim())),
      readToEnd: row.first_opened_at ? activity.readToEnd : null,
      readSeconds: activity.seconds,
    }),
    templateSlug: row.templates?.slug ?? null,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    notifyOnOpen: row.notify_on_open,
    activity,
    replies: reactions.data.map((r) => ({
      reaction: r.reaction_type,
      message: r.message,
      at: r.created_at,
    })),
  };
}

/** D6 "Statistika" in the menu: the most recently opened letter, if any. */
export async function latestOpenedLetterId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('letters')
    .select('id')
    .not('first_opened_at', 'is', null)
    .is('archived_at', null)
    .order('first_opened_at', { ascending: false })
    .limit(1);
  if (error) throw new Error('Could not load letters.');
  return data[0]?.id ?? null;
}
