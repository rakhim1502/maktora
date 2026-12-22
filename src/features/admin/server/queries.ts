import 'server-only';

import { realEmail } from '@/features/auth/telegram-identity';
import {
  getCronSecret,
  getEmailEnv,
  getTelegramBotConfig,
  getTokenEncryptionKey,
  getUnlockCookieSecret,
  isTestSite,
} from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  ADMIN_PAGE_SIZE,
  ADMIN_PLANS,
  isAdminAction,
  OVERVIEW_DAYS,
  overviewSchema,
  toAdminAccount,
  toAdminLetter,
  toPage,
  type AccountRecord,
  type AdminAccount,
  type AdminLetter,
  type AdminLogEntry,
  type AdminOverview,
  type AdminPage,
  type LetterFilter,
  type LetterRecord,
  type SystemStatus,
} from '../model';
import { getAdmin } from './access';

/**
 * What the panel reads. Each query checks the admin itself before using the
 * service role, whatever the page did. `null` means the database does not have
 * the panel's migration yet (20261225100000_admin.sql); the pages say so.
 */

/** PostgREST: unknown function / unknown table; Postgres: undefined table. */
const NOT_MIGRATED = new Set(['PGRST202', 'PGRST205', '42P01']);

async function client() {
  if (!(await getAdmin())) throw new Error('Not an admin.');
  return createAdminClient();
}

function failed(error: { code?: string }, what: string): null {
  if (error.code && NOT_MIGRATED.has(error.code)) return null;
  throw new Error(`Could not load ${what}.`);
}

export async function getAdminOverview(timeZone: string): Promise<AdminOverview | null> {
  const db = await client();
  const { data, error } = await db.rpc('admin_overview', {
    p_days: OVERVIEW_DAYS,
    p_timezone: timeZone,
  });
  return error ? failed(error, 'the overview') : overviewSchema.parse(data);
}

export async function listAccounts(
  q: string,
  page: number,
  now: Date,
): Promise<AdminPage<AdminAccount> | null> {
  const db = await client();
  const { data, error } = await db.rpc('admin_accounts', {
    p_search: q,
    p_limit: ADMIN_PAGE_SIZE,
    p_offset: (page - 1) * ADMIN_PAGE_SIZE,
  });
  if (error) return failed(error, 'the accounts');
  const rows = data as AccountRecord[];
  return toPage(
    rows.map((row) => toAdminAccount(row, now, realEmail)),
    rows[0]?.total ?? 0,
    page,
  );
}

/** One account, 'notFound', or null without the migration. */
export async function getAccount(
  userId: string,
  now: Date,
): Promise<AdminAccount | 'notFound' | null> {
  const db = await client();
  const { data, error } = await db.rpc('admin_accounts', { p_user: userId, p_limit: 1 });
  if (error) return failed(error, 'the account');
  const row = (data as AccountRecord[])[0];
  return row ? toAdminAccount(row, now, realEmail) : 'notFound';
}

export async function listAdminLetters(
  input: { filter: LetterFilter; owner?: string; letter?: string; page: number },
  now: Date,
): Promise<AdminPage<AdminLetter> | null> {
  const db = await client();
  const { data, error } = await db.rpc('admin_letters', {
    p_filter: input.filter,
    p_limit: ADMIN_PAGE_SIZE,
    p_offset: (input.page - 1) * ADMIN_PAGE_SIZE,
    ...(input.owner ? { p_owner: input.owner } : {}),
    ...(input.letter ? { p_letter: input.letter } : {}),
  });
  if (error) return failed(error, 'the letters');
  const rows = data as LetterRecord[];
  return toPage(
    rows.map((row) => toAdminLetter(row, now, realEmail)),
    rows[0]?.total ?? 0,
    input.page,
  );
}

/** The latest changes made from the panel, newest first. */
export async function listAdminLog(limit = 100): Promise<AdminLogEntry[] | null> {
  const db = await client();
  const { data, error } = await db
    .from('admin_actions')
    .select('id, action, target_user, target_letter, detail, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return failed(error, 'the log');
  return data.flatMap((row): AdminLogEntry[] => {
    if (!isAdminAction(row.action)) return [];
    const detail = row.detail as { plan?: unknown };
    return [
      {
        id: row.id,
        action: row.action,
        at: row.created_at,
        targetUser: row.target_user,
        targetLetter: row.target_letter,
        plan: ADMIN_PLANS.find((id) => id === detail.plan) ?? null,
      },
    ];
  });
}

export function getSystemStatus(): SystemStatus {
  return {
    email: getEmailEnv().configured,
    telegram: Boolean(getTelegramBotConfig()?.username),
    jobs: getCronSecret() !== null,
    links: getTokenEncryptionKey() !== null,
    locks: getUnlockCookieSecret() !== null,
    testSite: isTestSite(),
  };
}
