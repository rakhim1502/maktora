'use server';

import { z } from 'zod';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { getAdminAccounts } from '@/lib/env';
import { hashTokenForQuery } from '@/lib/security/tokens';
import { createAdminClient } from '@/lib/supabase/admin';
import type { TablesInsert } from '@/types/database';
import {
  ADMIN_PLANS,
  ADMIN_PROVIDER,
  planEnd,
  tokenFromLink,
  type AdminActionKind,
} from '../model';
import { getAdmin, isAdminAccount } from './access';

/**
 * What the admin can change. Every action proves the admin again, is rate
 * limited, and is written to the log BEFORE it happens: if the log cannot be
 * written nothing is changed, so no change goes unrecorded (a change that then
 * fails leaves its entry behind).
 */

export type AdminErrorCode =
  'notAllowed' | 'notFound' | 'invalid' | 'protected' | 'rateLimited' | 'generic';

export type AdminResult<T extends object = object> =
  ({ ok: true } & T) | { ok: false; code: AdminErrorCode };

const fail = (code: AdminErrorCode) => ({ ok: false as const, code });
const idSchema = z.uuid();

/** Supabase has no "for ever": a hundred years. */
const BLOCK_DURATION = '876000h';

type AdminClient = ReturnType<typeof createAdminClient>;

async function begin(): Promise<
  { ok: true; adminId: string; db: AdminClient } | { ok: false; code: AdminErrorCode }
> {
  const admin = await getAdmin();
  if (!admin) return fail('notAllowed');
  if (!(await checkRateLimit(RATE_LIMITS.adminPerUser, admin.id))) return fail('rateLimited');
  return { ok: true, adminId: admin.id, db: createAdminClient() };
}

async function record(
  db: AdminClient,
  entry: TablesInsert<'admin_actions'> & { action: AdminActionKind },
): Promise<boolean> {
  const { error } = await db.from('admin_actions').insert(entry);
  if (error) console.error(`[admin] log not written: ${error.code ?? 'error'}`);
  return !error;
}

async function findAccount(db: AdminClient, id: string) {
  const { data, error } = await db.auth.admin.getUserById(id);
  return error ? null : data.user;
}

// ── Accounts ─────────────────────────────────────────────────────────────────

/**
 * Blocks or unblocks signing in. The person's letters and links stay as they
 * are. A session that is already open lasts until its token runs out (an hour
 * at most, Supabase's default).
 */
export async function setBlockedAction(userId: unknown, blocked: unknown): Promise<AdminResult> {
  const id = idSchema.safeParse(userId);
  if (!id.success || typeof blocked !== 'boolean') return fail('invalid');
  const start = await begin();
  if (!start.ok) return start;
  const { db, adminId } = start;

  const account = await findAccount(db, id.data);
  if (!account) return fail('notFound');
  // Nobody can lock the admins (or themselves) out from here.
  if (blocked && (id.data === adminId || isAdminAccount(account, getAdminAccounts())))
    return fail('protected');

  const logged = await record(db, {
    admin_id: adminId,
    action: blocked ? 'block_account' : 'unblock_account',
    target_user: id.data,
  });
  if (!logged) return fail('generic');
  const { error } = await db.auth.admin.updateUserById(id.data, {
    ban_duration: blocked ? BLOCK_DURATION : 'none',
  });
  return error ? fail('generic') : { ok: true };
}

/** Gives the account one more letter (a credit). */
export async function grantLetterAction(userId: unknown): Promise<AdminResult> {
  const id = idSchema.safeParse(userId);
  if (!id.success) return fail('invalid');
  const start = await begin();
  if (!start.ok) return start;
  const { db, adminId } = start;

  if (!(await findAccount(db, id.data))) return fail('notFound');
  const logged = await record(db, {
    admin_id: adminId,
    action: 'grant_letter',
    target_user: id.data,
  });
  if (!logged) return fail('generic');
  const { error } = await db.from('letter_credits').insert({ user_id: id.data, source: 'grant' });
  return error ? fail('generic') : { ok: true };
}

const planSchema = z.object({
  plan: z.enum(ADMIN_PLANS),
  months: z.union([z.literal(1), z.literal(3), z.literal(12), z.null()]),
});

export type PlanInput = z.input<typeof planSchema>;

/** Gives a plan, replacing one given earlier from here. A paid one is not touched. */
export async function setPlanAction(userId: unknown, input: unknown): Promise<AdminResult> {
  const id = idSchema.safeParse(userId);
  const parsed = planSchema.safeParse(input);
  if (!id.success || !parsed.success) return fail('invalid');
  const start = await begin();
  if (!start.ok) return start;
  const { db, adminId } = start;

  if (!(await findAccount(db, id.data))) return fail('notFound');
  const { plan, months } = parsed.data;
  const logged = await record(db, {
    admin_id: adminId,
    action: 'set_plan',
    target_user: id.data,
    detail: { plan, months },
  });
  if (!logged) return fail('generic');
  const { error } = await db.from('subscriptions').upsert(
    {
      user_id: id.data,
      plan_id: plan,
      status: 'active',
      current_period_end: planEnd(months, new Date()),
      provider: ADMIN_PROVIDER,
      provider_ref: id.data,
    },
    { onConflict: 'provider,provider_ref' },
  );
  return error ? fail('generic') : { ok: true };
}

/** Ends the plan given from here. */
export async function endPlanAction(userId: unknown): Promise<AdminResult> {
  const id = idSchema.safeParse(userId);
  if (!id.success) return fail('invalid');
  const start = await begin();
  if (!start.ok) return start;
  const { db, adminId } = start;

  const logged = await record(db, {
    admin_id: adminId,
    action: 'end_plan',
    target_user: id.data,
  });
  if (!logged) return fail('generic');
  const { data, error } = await db
    .from('subscriptions')
    .update({ status: 'canceled' })
    .eq('user_id', id.data)
    .eq('provider', ADMIN_PROVIDER)
    .select('id');
  if (error) return fail('generic');
  return data.length > 0 ? { ok: true } : fail('notFound');
}

// ── Letters ──────────────────────────────────────────────────────────────────

/**
 * Closes a letter's link for good: it stops opening at once and its sender
 * cannot make a new one. The letter itself stays in the sender's archive, and
 * its words are not read here.
 */
export async function closeLetterAction(letterId: unknown): Promise<AdminResult> {
  const id = idSchema.safeParse(letterId);
  if (!id.success) return fail('invalid');
  const start = await begin();
  if (!start.ok) return start;
  const { db, adminId } = start;

  const letter = await db
    .from('letters')
    .select('id, owner_id, status, revoked_at')
    .eq('id', id.data)
    .maybeSingle();
  if (letter.error) return fail('generic');
  if (!letter.data) return fail('notFound');
  if (letter.data.status === 'draft') return fail('invalid');

  const logged = await record(db, {
    admin_id: adminId,
    action: 'close_letter',
    target_user: letter.data.owner_id,
    target_letter: id.data,
  });
  if (!logged) return fail('generic');
  const now = new Date().toISOString();
  const { error } = await db
    .from('letters')
    .update({
      status: 'revoked',
      revoked_at: letter.data.revoked_at ?? now,
      public_token_hash: null,
      token_ciphertext: null,
      closed_by_admin_at: now,
    })
    .eq('id', id.data)
    .neq('status', 'draft');
  return error ? fail('generic') : { ok: true };
}

/** Lets the sender give a closed letter a new link again. The old link stays dead. */
export async function allowLetterAction(letterId: unknown): Promise<AdminResult> {
  const id = idSchema.safeParse(letterId);
  if (!id.success) return fail('invalid');
  const start = await begin();
  if (!start.ok) return start;
  const { db, adminId } = start;

  const letter = await db.from('letters').select('id, owner_id').eq('id', id.data).maybeSingle();
  if (letter.error) return fail('generic');
  if (!letter.data) return fail('notFound');

  const logged = await record(db, {
    admin_id: adminId,
    action: 'allow_letter',
    target_user: letter.data.owner_id,
    target_letter: id.data,
  });
  if (!logged) return fail('generic');
  const { error } = await db.from('letters').update({ closed_by_admin_at: null }).eq('id', id.data);
  return error ? fail('generic') : { ok: true };
}

/**
 * Finds the letter behind a reported link. An action, not a search in the
 * address: a link's token must not end up in the address bar or access logs.
 */
export async function findLetterAction(link: unknown): Promise<AdminResult<{ id: string }>> {
  const token = tokenFromLink(link);
  if (!token) return fail('invalid');
  const start = await begin();
  if (!start.ok) return start;

  const { data, error } = await start.db
    .from('letters')
    .select('id')
    .eq('public_token_hash', hashTokenForQuery(token))
    .maybeSingle();
  if (error) return fail('generic');
  return data ? { ok: true, id: data.id } : fail('notFound');
}
