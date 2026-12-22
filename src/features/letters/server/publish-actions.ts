'use server';

import { getLocale } from 'next-intl/server';
import { getPathname } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { getCurrentUser } from '@/lib/auth/session';
import { getPublicEnv, getTokenEncryptionKey, isSupabaseConfigured } from '@/lib/env';
import {
  encryptToken,
  generateToken,
  hashTokenForQuery,
  parseEncryptionKey,
  TokenKeyError,
} from '@/lib/security/tokens';
import { createAdminClient } from '@/lib/supabase/admin';
import { getEntitlements } from '@/features/billing/server/entitlements';
import { getOwnProfile } from '@/features/profiles/server/queries';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { checkReadiness, hasBlockers } from '../readiness';
import { linkExpiresAt, zonedToUtc } from '../schedule';
import { studioPath } from '../steps';
import { notifyOwner } from '@/features/notifications/server/notify-owner';
import { deliverLetterEmail, type DeliveryOutcome } from './delivery';
import { loadStudioDraft } from './queries';
import { failure, type StudioResult } from './results';

/**
 * S09 "Muhrlash va yuborish". Seals a draft: checks it is complete and within
 * the plan, creates the link (only its hash is stored, plus an encrypted copy
 * for "copy link"), consumes a letter credit when billing is live, and sends
 * the emails it promised. Runs as the service role after every check.
 */
export async function publishLetterAction(
  letterId: string,
  options: { notifyOnOpen: boolean },
): Promise<StudioResult<{ delivery: DeliveryOutcome }>> {
  if (!isSupabaseConfigured()) return failure('unavailable');
  const user = await getCurrentUser();
  if (!user) return failure('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.publishPerUser, user.id))) return failure('rateLimited');

  const draft = await loadStudioDraft(letterId);
  if (!draft) return failure('notFound');
  if (draft.status === 'published') return { ok: true, delivery: 'link' };
  if (draft.status !== 'draft') return failure('frozen');

  const entitlements = await getEntitlements();
  const now = new Date();
  const issues = checkReadiness({
    draft: { ...draft, notifyOnOpen: options.notifyOnOpen },
    limits: entitlements.limits,
    canPublish: entitlements.canPublish,
    now,
  });
  if (hasBlockers(issues)) return failure('notReady', { issues });

  let key: Buffer;
  try {
    key = parseEncryptionKey(getTokenEncryptionKey() ?? undefined);
  } catch (error) {
    if (error instanceof TokenKeyError) return failure('unavailable');
    throw error;
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return failure('unavailable');
  }

  // A credit is taken before sealing and given back if sealing fails.
  let creditId: string | null = null;
  if (entitlements.source === 'credit') {
    const { data: credits } = await admin
      .from('letter_credits')
      .select('id, source')
      .eq('user_id', user.id)
      .is('consumed_at', null);
    const pick = credits?.find((c) => c.source === 'free_first') ?? credits?.[0];
    if (!pick) return failure('limit');
    const taken = await admin
      .from('letter_credits')
      .update({ consumed_at: now.toISOString(), letter_id: letterId })
      .eq('id', pick.id)
      .is('consumed_at', null)
      .select('id')
      .maybeSingle();
    if (taken.error || !taken.data) return failure('limit');
    creditId = taken.data.id;
  }

  const token = generateToken();
  const scheduledAt = draft.schedule ? zonedToUtc(draft.schedule, draft.schedule.timeZone) : null;
  const expiresAt = linkExpiresAt({
    policy: draft.expiryPolicy,
    publishedAt: now,
    scheduledAt,
    firstOpenedAt: null,
    planLifetimeDays: entitlements.limits?.linkLifetimeDays ?? null,
  });

  const sealed = await admin
    .from('letters')
    .update({
      status: 'published',
      public_token_hash: hashTokenForQuery(token),
      token_ciphertext: encryptToken(token, key, letterId),
      published_at: now.toISOString(),
      expires_at: expiresAt?.toISOString() ?? null,
      notify_on_open: options.notifyOnOpen,
      current_step: 9,
    })
    .eq('id', letterId)
    .eq('owner_id', user.id)
    .eq('status', 'draft')
    .is('first_opened_at', null)
    .select('id')
    .maybeSingle();

  if (sealed.error || !sealed.data) {
    if (creditId) {
      await admin
        .from('letter_credits')
        .update({ consumed_at: null, letter_id: null })
        .eq('id', creditId);
    }
    return failure(sealed.error ? 'generic' : 'conflict');
  }

  // Emails: best effort, reported honestly. Sealing has already succeeded.
  const locale = (await getLocale()) as Locale;
  const profile = await getOwnProfile(user.id);
  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
  const opensLater = scheduledAt !== null && scheduledAt.getTime() > now.getTime();

  let delivery: DeliveryOutcome = 'link';
  if (draft.deliveryChannel === 'email') {
    delivery = opensLater
      ? 'emailLater'
      : await deliverLetterEmail(admin, {
          letterId,
          token,
          locale,
          senderName: draft.senderName ?? profile?.display_name ?? null,
          recipientName: draft.recipientName ?? '',
          recipientEmail: draft.recipientEmail ?? '',
          locked: draft.lock.type !== 'none',
        });
  }

  // The "sealed" note, by email or through the Maktora bot. Best effort.
  await notifyOwner(admin, user.id, 'letter.sealed', {
    kind: 'sealed',
    locale: profile?.locale === 'en' ? 'en' : locale,
    senderName: profile?.display_name ?? null,
    recipientName: draft.recipientName ?? '',
    opensAt: opensLater ? scheduledAt : null,
    timeZone: draft.schedule?.timeZone ?? profile?.timezone ?? 'Asia/Tashkent',
    delivery,
    studioUrl: appUrl + getPathname({ href: studioPath(letterId, 'sent'), locale }),
  }).catch(() => undefined);

  return { ok: true, delivery };
}
