import 'server-only';

import { getPublicEnv } from '@/lib/env';
import { renderLetterEmail } from '@/lib/email/letter-emails';
import type { createAdminClient } from '@/lib/supabase/admin';
import { sendEmail } from '@/features/notifications/server/send-email';
import { recipientEmailSchema } from '../schemas';
import { letterUrl } from '../share';

/**
 * Letter emails. Every function returns what really happened; nothing claims
 * an email went out unless the provider accepted it.
 */

/** What S10 tells the sender about delivery. */
export type DeliveryOutcome = 'link' | 'emailNow' | 'emailLater' | 'emailFailed';

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Emails the recipient their link and records it (delivered_at), or counts a
 * failed attempt so the scheduled job can retry a few times.
 */
export async function deliverLetterEmail(
  admin: Admin,
  input: {
    letterId: string;
    token: string;
    locale: 'uz' | 'en';
    senderName: string | null;
    recipientName: string;
    recipientEmail: string;
    locked: boolean;
    attempts?: number;
  },
): Promise<'emailNow' | 'emailFailed'> {
  const address = recipientEmailSchema.safeParse(input.recipientEmail);
  if (!address.success) return 'emailFailed';

  const email = renderLetterEmail({
    kind: 'forYou',
    locale: input.locale,
    senderName: input.senderName,
    recipientName: input.recipientName,
    locked: input.locked,
    letterUrl: letterUrl(getPublicEnv().NEXT_PUBLIC_APP_URL, input.token, input.locale),
  });
  const result = await sendEmail({
    to: address.data,
    ...email,
    kind: 'letter.forYou',
    idempotencyKey: `letter-for-you-${input.letterId}`,
  });

  if (result.status === 'sent') {
    await admin
      .from('letters')
      .update({ delivered_at: new Date().toISOString() })
      .eq('id', input.letterId);
    return 'emailNow';
  }
  await admin
    .from('letters')
    .update({ delivery_attempts: Math.min((input.attempts ?? 0) + 1, 20) })
    .eq('id', input.letterId);
  return 'emailFailed';
}

/** The sender's "your letter is sealed" email. Failure is logged, not fatal. */
export async function sendSealedEmail(input: {
  to: string;
  locale: 'uz' | 'en';
  senderName: string | null;
  recipientName: string;
  opensAt: Date | null;
  timeZone: string;
  delivery: DeliveryOutcome;
  studioUrl: string;
}): Promise<void> {
  const email = renderLetterEmail({ kind: 'sealed', ...input });
  await sendEmail({ to: input.to, ...email, kind: 'letter.sealed' });
}
