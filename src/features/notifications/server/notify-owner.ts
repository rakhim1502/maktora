import 'server-only';

import { realEmail } from '@/features/auth/telegram-identity';
import {
  letterMessageParts,
  renderLetterEmail,
  type LetterEmailInput,
} from '@/lib/email/letter-emails';
import type { SendResult } from '@/lib/notifications/types';
import type { createAdminClient } from '@/lib/supabase/admin';
import { getTelegramProvider, telegramLetterMessage } from '@/lib/telegram/bot';
import { logSend, sendEmail, telegramHash } from './send-email';

type Admin = ReturnType<typeof createAdminClient>;

export type OwnerChannel = 'email' | 'telegram';

/**
 * Tells a sender about their letter (sealed, opened, a reply, it opens
 * tomorrow, its time has come), wherever they read it:
 *
 *  - their chosen channel first (profiles.notify_channel), then the other;
 *  - Telegram only with a linked account the bot may still write to, and a
 *    configured bot. A refusal (blocked bot) is remembered, and email is tried;
 *  - email only to a real address, never to a Telegram placeholder.
 *
 * Exactly one message goes out at most: the next channel is tried only when
 * the previous one did not deliver. The result says what really happened.
 */
export async function notifyOwner(
  admin: Admin,
  ownerId: string,
  kind: string,
  input: LetterEmailInput,
): Promise<{ channel: OwnerChannel | null; result: SendResult | null }> {
  const [profile, telegram, owner] = await Promise.all([
    admin.from('profiles').select('notify_channel').eq('id', ownerId).maybeSingle(),
    admin
      .from('telegram_accounts')
      .select('telegram_id, messages_allowed')
      .eq('user_id', ownerId)
      .maybeSingle(),
    admin.auth.admin.getUserById(ownerId),
  ]);

  const email = realEmail(owner.data.user?.email);
  const chat =
    telegram.data && telegram.data.messages_allowed ? String(telegram.data.telegram_id) : null;
  const preferred: OwnerChannel =
    profile.data?.notify_channel === 'telegram' ? 'telegram' : 'email';
  const order: OwnerChannel[] =
    preferred === 'telegram' ? ['telegram', 'email'] : ['email', 'telegram'];

  let last: { channel: OwnerChannel; result: SendResult } | null = null;
  for (const channel of order) {
    if (channel === 'telegram' && chat) {
      const provider = getTelegramProvider();
      if (provider.name === 'none') continue;
      const result = await provider.send({
        chatId: chat,
        kind,
        ...telegramLetterMessage(letterMessageParts(input)),
      });
      await logSend('telegram', kind, telegramHash(chat), result);
      if (result.status === 'blocked') {
        await admin
          .from('telegram_accounts')
          .update({ messages_allowed: false })
          .eq('user_id', ownerId);
      }
      last = { channel, result };
      if (result.status === 'sent') return last;
    }
    if (channel === 'email' && email) {
      const result = await sendEmail({ to: email, ...renderLetterEmail(input), kind });
      last = { channel, result };
      if (result.status === 'sent') return last;
    }
  }
  return last ?? { channel: null, result: null };
}
