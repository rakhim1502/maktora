import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Locale } from '@/i18n/routing';
import type { createAdminClient } from '@/lib/supabase/admin';
import type { TelegramIdentity } from '@/lib/telegram/oidc';
import type { Database } from '@/types/database';
import { telegramPlaceholderEmail } from '../telegram-identity';

/**
 * Telegram accounts on Supabase Auth.
 *
 * The person is recognised by their Telegram id (`telegram_accounts`). A new
 * one gets an account with a placeholder address that never receives mail
 * (see ../telegram-identity.ts). The session is opened server-side: the admin
 * API makes a one-time sign-in token for the account and the server verifies
 * it at once, which sets the usual session cookie. No email is sent; the
 * token never leaves the server.
 */

type Admin = ReturnType<typeof createAdminClient>;
type Server = SupabaseClient<Database>;

const UNIQUE_VIOLATION = '23505';

/** The account for this Telegram id: found, or made now. Null when Supabase fails. */
export async function findOrCreateTelegramUser(
  admin: Admin,
  identity: TelegramIdentity,
  locale: Locale,
): Promise<{ userId: string; created: boolean } | null> {
  const existing = await findByTelegramId(admin, identity.telegramId);
  if (existing === undefined) return null;
  if (existing) {
    // They just signed in through Telegram, which asked to let the bot write.
    await admin
      .from('telegram_accounts')
      .update({ display_name: identity.name, messages_allowed: true })
      .eq('user_id', existing);
    return { userId: existing, created: false };
  }

  const email = telegramPlaceholderEmail(identity.telegramId);
  let userId: string | null = null;
  let created = false;
  const made = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: {
      ...(identity.name ? { display_name: identity.name.slice(0, 80) } : {}),
      locale,
      signup_method: 'telegram',
    },
  });
  if (made.data.user) {
    userId = made.data.user.id;
    created = true;
  } else {
    // Left behind by an earlier attempt that stopped before linking: the
    // placeholder address is derived from the id, so it is that person's.
    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
    userId = link.data.user?.id ?? null;
  }
  if (!userId) return null;

  const linked = await admin.from('telegram_accounts').insert({
    user_id: userId,
    telegram_id: Number(identity.telegramId),
    display_name: identity.name,
  });
  if (linked.error) {
    if (linked.error.code !== UNIQUE_VIOLATION) return null;
    // Another tab signed the same person in at the same moment and won.
    if (created) await admin.auth.admin.deleteUser(userId);
    const winner = await findByTelegramId(admin, identity.telegramId);
    return winner ? { userId: winner, created: false } : null;
  }
  // Their notifications come through the bot: there is no email to write to.
  await admin.from('profiles').update({ notify_channel: 'telegram' }).eq('id', userId);
  return { userId, created };
}

/** The linked account's id, `null` when none, `undefined` when the lookup failed. */
async function findByTelegramId(
  admin: Admin,
  telegramId: string,
): Promise<string | null | undefined> {
  const { data, error } = await admin
    .from('telegram_accounts')
    .select('user_id')
    .eq('telegram_id', Number(telegramId))
    .maybeSingle();
  if (error) return undefined;
  return data?.user_id ?? null;
}

export type LinkOutcome = 'linked' | 'taken' | 'failed';

/**
 * Links Telegram to the signed-in account (settings). Replaces an earlier
 * Telegram on the same account; refuses one that belongs to another account.
 */
export async function linkTelegramAccount(
  admin: Admin,
  userId: string,
  identity: TelegramIdentity,
): Promise<LinkOutcome> {
  const owner = await findByTelegramId(admin, identity.telegramId);
  if (owner === undefined) return 'failed';
  if (owner && owner !== userId) return 'taken';
  const { error } = await admin.from('telegram_accounts').upsert(
    {
      user_id: userId,
      telegram_id: Number(identity.telegramId),
      display_name: identity.name,
      messages_allowed: true,
      linked_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) return error.code === UNIQUE_VIOLATION ? 'taken' : 'failed';
  return 'linked';
}

/**
 * Signs the browser in as this account: a one-time token from the admin API,
 * verified at once by the request's own client, which writes the session
 * cookie. Returns false if either step fails.
 */
export async function openSession(admin: Admin, server: Server, userId: string): Promise<boolean> {
  const { data } = await admin.auth.admin.getUserById(userId);
  const email = data.user?.email;
  if (!email) return false;
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) return false;
  const { error } = await server.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  return !error;
}

// ── The round trip through Telegram ─────────────────────────────────────────

/** Kept in an httpOnly cookie between leaving for Telegram and coming back. */
export interface TelegramFlow {
  state: string;
  verifier: string;
  intent: 'signIn' | 'link';
  /** For `link`: the account that started it; the callback must be the same. */
  userId: string | null;
  next: string;
  locale: Locale;
}

export const TELEGRAM_FLOW_COOKIE = 'mk_tg';
export const TELEGRAM_FLOW_SECONDS = 10 * 60;
export const TELEGRAM_FLOW_PATH = '/api/auth/telegram';

export function encodeFlow(flow: TelegramFlow): string {
  return Buffer.from(JSON.stringify(flow)).toString('base64url');
}

export function decodeFlow(value: string | undefined): TelegramFlow | null {
  if (!value || value.length > 2048) return null;
  try {
    const flow = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as TelegramFlow;
    const ok =
      typeof flow.state === 'string' &&
      typeof flow.verifier === 'string' &&
      (flow.intent === 'signIn' || flow.intent === 'link') &&
      (flow.userId === null || typeof flow.userId === 'string') &&
      typeof flow.next === 'string' &&
      (flow.locale === 'uz' || flow.locale === 'en');
    return ok ? flow : null;
  } catch {
    return null;
  }
}
