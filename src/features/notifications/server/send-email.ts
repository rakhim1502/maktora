import 'server-only';

import { getEmailProvider } from '@/lib/email/providers';
import { isSupabaseConfigured } from '@/lib/env';
import { emailHash } from '@/lib/security/hash';
import type { EmailMessage, SendResult } from '@/lib/notifications/types';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Sends one email through the configured provider and records the outcome in
 * `email_log` (kind, hashed address, provider, status — never the content).
 *
 * The returned result is the truth: callers show "sent" only for `sent`.
 */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  const result = await getEmailProvider().send(message);
  await logEmail(message, result);
  return result;
}

async function logEmail(message: EmailMessage, result: SendResult): Promise<void> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { error } = await createAdminClient()
      .from('email_log')
      .insert({
        kind: message.kind.slice(0, 40),
        to_hash: emailHash(message.to),
        provider: result.provider === 'resend' ? 'resend' : 'dev',
        status: result.status,
        provider_message_id: result.status === 'sent' ? result.providerMessageId : null,
        error: result.status === 'failed' ? result.error.slice(0, 500) : null,
      });
    if (error) console.error(`[email] log write failed: ${error.code ?? 'error'}`);
  } catch (error) {
    console.error(`[email] log write failed: ${(error as Error).name}`);
  }
}
