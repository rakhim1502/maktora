import { NextResponse, type NextRequest } from 'next/server';
import {
  getCronSecret,
  getPublicEnv,
  getTokenEncryptionKey,
  isSupabaseConfigured,
} from '@/lib/env';
import { renderLetterEmail } from '@/lib/email/letter-emails';
import { safeEqual } from '@/lib/security/hash';
import { DEFAULT_TIMEZONE } from '@/lib/utils/time';
import { decryptToken, parseEncryptionKey } from '@/lib/security/tokens';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPathname } from '@/i18n/navigation';
import { isReminderDue } from '@/features/letters/schedule';
import { deliverLetterEmail } from '@/features/letters/server/delivery';
import { studioPath } from '@/features/letters/steps';
import { sendEmail } from '@/features/notifications/server/send-email';

/**
 * Scheduled job: at a letter's opening time,
 *  - email the recipient their link (when the sender chose email delivery);
 *  - tell the sender their letter is now open;
 * and the evening before it, remind senders who asked for that.
 * Called by the platform's cron with `Authorization: Bearer <CRON_SECRET>`.
 * Access never depends on this job: the letter page checks the time itself.
 */

const BATCH = 50;
const MAX_ATTEMPTS = 5;
/** Letters looked at per run for reminders (most belong to senders who did not ask). */
const REMINDER_SCAN = 500;

export const dynamic = 'force-dynamic';

type Profile = { locale: string; display_name: string | null };

async function profilesOf(admin: ReturnType<typeof createAdminClient>, ids: string[]) {
  const unique = [...new Set(ids)];
  const map = new Map<string, Profile>();
  if (unique.length === 0) return map;
  const { data } = await admin.from('profiles').select('id, locale, display_name').in('id', unique);
  for (const p of data ?? []) map.set(p.id, p);
  return map;
}

export async function GET(request: NextRequest) {
  const secret = getCronSecret();
  const given = request.headers.get('authorization')?.replace(/^Bearer\s+/u, '') ?? '';
  if (!secret || !safeEqual(given, secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!isSupabaseConfigured())
    return NextResponse.json({ error: 'not configured' }, { status: 503 });

  const admin = createAdminClient();
  const now = new Date().toISOString();
  let delivered = 0;
  let failed = 0;
  let notified = 0;
  let reminded = 0;

  // 1. Recipient emails that are due.
  const due = await admin
    .from('letters')
    .select(
      'id, owner_id, token_ciphertext, recipient_name, recipient_email, sender_display_name, lock_type, delivery_attempts',
    )
    .eq('status', 'published')
    .eq('delivery_channel', 'email')
    .is('delivered_at', null)
    .lt('delivery_attempts', MAX_ATTEMPTS)
    .or(`scheduled_at.is.null,scheduled_at.lte.${now}`)
    .limit(BATCH);

  const key = (() => {
    try {
      return parseEncryptionKey(getTokenEncryptionKey() ?? undefined);
    } catch {
      return null;
    }
  })();

  const dueProfiles = await profilesOf(
    admin,
    (due.data ?? []).map((l) => l.owner_id),
  );
  for (const letter of due.data ?? []) {
    const profile = dueProfiles.get(letter.owner_id);
    const token =
      key && letter.token_ciphertext ? decryptToken(letter.token_ciphertext, key, letter.id) : null;
    if (!token) {
      failed++;
      continue;
    }
    const outcome = await deliverLetterEmail(admin, {
      letterId: letter.id,
      token,
      locale: profile?.locale === 'en' ? 'en' : 'uz',
      senderName: letter.sender_display_name ?? profile?.display_name ?? null,
      recipientName: letter.recipient_name ?? '',
      recipientEmail: letter.recipient_email ?? '',
      locked: letter.lock_type !== 'none',
      attempts: letter.delivery_attempts,
    });
    if (outcome === 'emailNow') delivered++;
    else failed++;
  }

  // 2. "Your letter is open now" for scheduled letters whose time has come.
  const revealed = await admin
    .from('letters')
    .select('id, owner_id, recipient_name')
    .eq('status', 'published')
    .not('scheduled_at', 'is', null)
    .lte('scheduled_at', now)
    .is('reveal_notified_at', null)
    .limit(BATCH);

  const revealedProfiles = await profilesOf(
    admin,
    (revealed.data ?? []).map((l) => l.owner_id),
  );
  for (const letter of revealed.data ?? []) {
    const profile = revealedProfiles.get(letter.owner_id);
    const locale = profile?.locale === 'en' ? 'en' : 'uz';
    // Marked first, and only by one run: a provider outage must not turn into
    // an email every run, and two overlapping runs must not both send it.
    const claimed = await admin
      .from('letters')
      .update({ reveal_notified_at: now })
      .eq('id', letter.id)
      .is('reveal_notified_at', null)
      .select('id')
      .maybeSingle();
    if (claimed.error || !claimed.data) continue;
    const owner = await admin.auth.admin.getUserById(letter.owner_id);
    const to = owner.data.user?.email;
    if (!to) continue;
    const email = renderLetterEmail({
      kind: 'revealed',
      locale,
      senderName: profile?.display_name ?? null,
      recipientName: letter.recipient_name ?? '',
      dashboardUrl: `${getPublicEnv().NEXT_PUBLIC_APP_URL}${locale === 'en' ? '/en' : ''}/dashboard`,
    });
    const result = await sendEmail({ to, ...email, kind: 'letter.revealed' });
    if (result.status === 'sent') notified++;
  }

  // 3. "It opens tomorrow": the evening before, in the letter's time zone, for
  //    senders who turned the reminder on. 19:00 the day before is at most
  //    29 hours ahead of an opening, so only that window is looked at;
  //    isReminderDue() decides per letter.
  const horizon = new Date(Date.now() + 30 * 3_600_000).toISOString();
  const upcoming = await admin
    .from('letters')
    .select('id, owner_id, recipient_name, sender_display_name, scheduled_at, reveal_timezone')
    .eq('status', 'published')
    .is('first_opened_at', null)
    .is('reminder_sent_at', null)
    .gt('scheduled_at', now)
    .lte('scheduled_at', horizon)
    .order('scheduled_at')
    .limit(REMINDER_SCAN);

  const owners = [...new Set((upcoming.data ?? []).map((l) => l.owner_id))];
  const wanting = new Map<string, Profile>();
  if (owners.length > 0) {
    const { data } = await admin
      .from('profiles')
      .select('id, locale, display_name')
      .in('id', owners)
      .eq('notify_before_reveal', true);
    for (const p of data ?? []) wanting.set(p.id, p);
  }

  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
  for (const letter of upcoming.data ?? []) {
    const profile = wanting.get(letter.owner_id);
    if (!profile || !letter.scheduled_at) continue;
    const opensAt = new Date(letter.scheduled_at);
    const timeZone = letter.reveal_timezone ?? DEFAULT_TIMEZONE;
    if (!isReminderDue(opensAt, timeZone, new Date(now))) continue;
    // Claimed before sending, like the reveal note above.
    const claimed = await admin
      .from('letters')
      .update({ reminder_sent_at: now })
      .eq('id', letter.id)
      .is('reminder_sent_at', null)
      .select('id')
      .maybeSingle();
    if (claimed.error || !claimed.data) continue;
    const owner = await admin.auth.admin.getUserById(letter.owner_id);
    const to = owner.data.user?.email;
    if (!to) continue;
    const locale = profile.locale === 'en' ? 'en' : 'uz';
    const email = renderLetterEmail({
      kind: 'reminder',
      locale,
      senderName: letter.sender_display_name ?? profile.display_name ?? null,
      recipientName: letter.recipient_name ?? '',
      opensAt,
      timeZone,
      editUrl: appUrl + getPathname({ href: studioPath(letter.id, 'letter'), locale }),
    });
    const result = await sendEmail({ to, ...email, kind: 'letter.reminder' });
    if (result.status === 'sent') reminded++;
  }

  return NextResponse.json({ delivered, failed, notified, reminded });
}
