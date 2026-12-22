'use server';

import { getCurrentUser } from '@/lib/auth/session';
import { isSupabaseConfigured } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { lockInputSchema, type LockInput, type LockSummary } from '../lock';
import { failure, type StudioResult } from './results';
import { hashLockAnswer, hashLockPassword } from './secrets';

/**
 * S07 "Qulf". Lock columns are not writable by users at all (column grants),
 * so this runs with the service role — AFTER proving, as the user, that the
 * letter is theirs and still unopened. Secrets are hashed here and never
 * returned; the answer is a summary the studio can show, with the letter's new
 * version (every update to a letter bumps it), so the studio's next autosave
 * is not mistaken for an edit from another window.
 */
export async function saveLockAction(
  letterId: string,
  input: LockInput,
): Promise<StudioResult<{ lock: LockSummary; version: number }>> {
  if (!isSupabaseConfigured()) return failure('unavailable');
  const user = await getCurrentUser();
  if (!user) return failure('sessionExpired');

  const parsed = lockInputSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const lock = parsed.data;

  // Ownership, as the user (RLS): another user's letter is simply not found.
  const supabase = await createSupabaseServerClient();
  const owned = await supabase
    .from('letters')
    .select('id, lock_type, status, first_opened_at')
    .eq('id', letterId)
    .maybeSingle();
  if (owned.error) return failure('generic');
  if (!owned.data) return failure('notFound');
  if (owned.data.status === 'revoked' || owned.data.first_opened_at) return failure('frozen');

  const needsHashing =
    (lock.type === 'password' && lock.password !== undefined) ||
    (lock.type === 'question' && lock.answers !== undefined);
  if (needsHashing && !(await checkRateLimit(RATE_LIMITS.lockSavePerUser, user.id))) {
    return failure('rateLimited');
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return failure('unavailable');
  }

  if (lock.type === 'none') {
    const { data: updated, error } = await admin
      .from('letters')
      .update({ lock_type: 'none', password_hash: null, lock_question: null, lock_hint: null })
      .eq('id', letterId)
      .eq('owner_id', user.id)
      .is('first_opened_at', null)
      .select('version')
      .maybeSingle();
    if (error) return failure('generic');
    if (!updated) return failure('frozen');
    await admin.from('letter_lock_answers').delete().eq('letter_id', letterId);
    return {
      ok: true,
      lock: { type: 'none', hasPassword: false, question: null, hint: null, answerCount: 0 },
      version: updated.version,
    };
  }

  if (lock.type === 'password') {
    if (lock.password === undefined && owned.data.lock_type !== 'password')
      return failure('invalid');
    const update =
      lock.password === undefined
        ? { lock_type: 'password' as const, lock_question: null, lock_hint: null }
        : {
            lock_type: 'password' as const,
            password_hash: await hashLockPassword(lock.password),
            lock_question: null,
            lock_hint: null,
          };
    const { data: updated, error } = await admin
      .from('letters')
      .update(update)
      .eq('id', letterId)
      .eq('owner_id', user.id)
      .is('first_opened_at', null)
      .select('version')
      .maybeSingle();
    if (error) return failure('generic');
    if (!updated) return failure('frozen');
    await admin.from('letter_lock_answers').delete().eq('letter_id', letterId);
    return {
      ok: true,
      lock: { type: 'password', hasPassword: true, question: null, hint: null, answerCount: 0 },
      version: updated.version,
    };
  }

  // Secret question.
  const hint = lock.hint?.trim() || null;
  const { data: updated, error } = await admin
    .from('letters')
    .update({
      lock_type: 'question',
      password_hash: null,
      lock_question: lock.question,
      lock_hint: hint,
    })
    .eq('id', letterId)
    .eq('owner_id', user.id)
    .is('first_opened_at', null)
    .select('version')
    .maybeSingle();
  if (error) return failure('generic');
  if (!updated) return failure('frozen');

  let answerCount: number;
  if (lock.answers !== undefined) {
    const unique = [
      ...new Map(lock.answers.map((a) => [a.trim().toLocaleLowerCase('uz'), a])).values(),
    ];
    const hashes = await Promise.all(unique.map(hashLockAnswer));
    const removed = await admin.from('letter_lock_answers').delete().eq('letter_id', letterId);
    if (removed.error) return failure('generic');
    const inserted = await admin
      .from('letter_lock_answers')
      .insert(hashes.map((answer_hash) => ({ letter_id: letterId, answer_hash })));
    if (inserted.error) return failure('generic');
    answerCount = hashes.length;
  } else {
    const { count, error: countError } = await admin
      .from('letter_lock_answers')
      .select('id', { count: 'exact', head: true })
      .eq('letter_id', letterId);
    if (countError) return failure('generic');
    answerCount = count ?? 0;
  }

  return {
    ok: true,
    lock: { type: 'question', hasPassword: false, question: lock.question, hint, answerCount },
    version: updated.version,
  };
}
