import 'server-only';

import { getEmailEnv } from '@/lib/env';
import type { EmailMessage, NotificationProvider, SendResult } from '@/lib/notifications/types';

export type EmailProvider = NotificationProvider<'email'>;

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

/** Resend over its HTTP API (no SDK needed). */
export function createResendProvider(apiKey: string, from: string): EmailProvider {
  return {
    channel: 'email',
    name: 'resend',
    async send(message: EmailMessage): Promise<SendResult> {
      try {
        const response = await fetch(RESEND_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}),
          },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text,
            tags: [{ name: 'kind', value: message.kind.replace(/[^A-Za-z0-9_-]/g, '_') }],
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) {
          // Resend's error body names the problem without echoing the message.
          const body = (await response.json().catch(() => null)) as { name?: string } | null;
          return {
            status: 'failed',
            provider: 'resend',
            error: `${response.status} ${body?.name ?? ''}`.trim(),
          };
        }
        const body = (await response.json().catch(() => null)) as { id?: string } | null;
        return { status: 'sent', provider: 'resend', providerMessageId: body?.id ?? null };
      } catch (error) {
        return { status: 'failed', provider: 'resend', error: (error as Error).name };
      }
    },
  };
}

/**
 * Used when Resend is not configured. Nothing is sent and the result says so.
 *
 * In development only, the plain-text body (which holds any sign-in link) is
 * printed to the server console so the flow can be completed locally. In
 * production nothing about the message is logged.
 */
export function createDevEmailProvider(isProduction: boolean): EmailProvider {
  return {
    channel: 'email',
    name: 'dev',
    async send(message: EmailMessage): Promise<SendResult> {
      if (isProduction) {
        console.error(
          `[email] NOT SENT (${message.kind}): RESEND_API_KEY / EMAIL_FROM are not set.`,
        );
      } else {
        console.info(
          [
            `[email] NOT SENT — development fallback (${message.kind})`,
            `  to: ${message.to}`,
            `  subject: ${message.subject}`,
            ...message.text.split('\n').map((line) => `  │ ${line}`),
          ].join('\n'),
        );
      }
      return { status: 'not_sent', provider: 'dev', reason: 'not_configured' };
    },
  };
}

export function getEmailProvider(): EmailProvider {
  const env = getEmailEnv();
  return env.configured
    ? createResendProvider(env.RESEND_API_KEY!, env.EMAIL_FROM!)
    : createDevEmailProvider(process.env.NODE_ENV === 'production');
}
