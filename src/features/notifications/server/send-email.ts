import 'server-only';

import { getEmailProvider } from '@/lib/email/providers';
import { isSupabaseConfigured } from '@/lib/env';
import { emailHash, sha256Hex } from '@/lib/security/hash';
import type { EmailMessage, SendResult, TelegramMessage } from '@/lib/notifications/types';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Sends one email through the configured provider and records the outcome in
 * `email_log` (kind, hashed address, provider, status — never the content).
 *
 * The returned result is the truth: callers show "sent" only for `sent`.
 */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  const result = await getEmailProvider().send(message);
  await logSend('email', message.kind, emailHash(message.to), result);
  return result;
}

/** The recipient of a Telegram message, hashed for the log like an address. */
export function telegramHash(chatId: TelegramMessage['chatId']): string {
  return sha256Hex(`telegram:${chatId}`);
}

/** One row in the send log: channel, kind, hashed recipient and outcome — never the content. */
export async function logSend(
  channel: 'email' | 'telegram',
  kind: string,
  toHash: string,
  result: SendResult,
): Promise<void> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { error } = await createAdminClient()
      .from('email_log')
      .insert({
        channel,
        kind: kind.slice(0, 40),
        to_hash: toHash,
        provider:
          channel === 'telegram' ? 'telegram' : result.provider === 'resend' ? 'resend' : 'dev',
        status: result.status === 'blocked' ? 'failed' : result.status,
        provider_message_id: result.status === 'sent' ? result.providerMessageId : null,
        error:
          result.status === 'failed'
            ? result.error.slice(0, 500)
            : result.status === 'blocked'
              ? 'blocked'
              : null,
      });
    if (error) console.error(`[notify] log write failed: ${error.code ?? 'error'}`);
  } catch (error) {
    console.error(`[notify] log write failed: ${(error as Error).name}`);
  }
}
