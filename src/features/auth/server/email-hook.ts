import 'server-only';

import { z } from 'zod';
import { renderAuthEmail, type AuthEmailKind } from '@/lib/email/auth-emails';
import { isPlaceholderEmail } from '../telegram-identity';
import type { EmailMessage, SendResult } from '@/lib/notifications/types';
import { safeNextPath } from '@/lib/security/redirect';
import { decodeWebhookSecret, verifyWebhook, type WebhookRequest } from '@/lib/security/webhooks';
import { CONFIRM_ROUTE } from '../routes';

/**
 * Supabase Auth "Send Email Hook": Supabase calls this instead of sending its
 * own email, so every account email is in the account's language and in the
 * Maktora design. https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook
 *
 * Links point at our confirm route with a token hash (not a PKCE code), so a
 * link works even when opened on another device than the one that asked.
 */

const payloadSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string().optional().default(''),
    new_email: z.string().optional(),
    user_metadata: z.record(z.string(), z.unknown()).optional().default({}),
  }),
  email_data: z.object({
    token: z.string().optional().default(''),
    token_hash: z.string().optional().default(''),
    redirect_to: z.string().optional().default(''),
    email_action_type: z.string(),
    site_url: z.string().optional().default(''),
    token_new: z.string().optional().default(''),
    token_hash_new: z.string().optional().default(''),
  }),
});

export type EmailHookPayload = z.infer<typeof payloadSchema>;

export type EmailHookResult =
  | { status: 200; body: Record<string, never> }
  | { status: 401 | 400 | 500 | 503; body: { error: { http_code: number; message: string } } };

function failure(status: 401 | 400 | 500 | 503, message: string): EmailHookResult {
  return { status, body: { error: { http_code: status, message } } };
}

/** Where the confirm route sends the user afterwards, by email type. */
function defaultNext(kind: AuthEmailKind): string {
  return kind === 'recovery' ? '/reset-password' : '/dashboard';
}

/** The `next` path our auth actions put in `redirect_to`, if it is ours. */
export function nextFromRedirect(redirectTo: string, appUrl: string, fallback: string): string {
  try {
    const url = new URL(redirectTo);
    if (url.origin !== new URL(appUrl).origin) return fallback;
    return safeNextPath(url.searchParams.get('next'), fallback);
  } catch {
    return fallback;
  }
}

export function confirmUrl(appUrl: string, tokenHash: string, type: string, next: string): string {
  const url = new URL(CONFIRM_ROUTE, appUrl);
  url.searchParams.set('token_hash', tokenHash);
  url.searchParams.set('type', type);
  url.searchParams.set('next', next);
  return url.toString();
}

const KIND_BY_ACTION: Record<string, AuthEmailKind> = {
  signup: 'signup',
  invite: 'signup',
  magiclink: 'magiclink',
  recovery: 'recovery',
  email_change: 'emailChange',
  reauthentication: 'reauthentication',
};

/** Builds the email(s) one hook call asks for. Exported for tests. */
export function buildAuthEmails(
  payload: EmailHookPayload,
  appUrl: string,
  webhookId: string,
): EmailMessage[] {
  const { user, email_data: data } = payload;
  const action = data.email_action_type;
  const kind = KIND_BY_ACTION[action];
  if (!kind) throw new Error(`Unsupported email action: ${action}`);

  const metaLocale = user.user_metadata.locale;
  const locale = metaLocale === 'en' ? 'en' : 'uz';
  const name =
    typeof user.user_metadata.display_name === 'string' ? user.user_metadata.display_name : null;
  const next = nextFromRedirect(data.redirect_to, appUrl, defaultNext(kind));

  const message = (
    to: string,
    rendered: { subject: string; html: string; text: string },
    suffix = '',
  ) => ({
    to,
    ...rendered,
    kind: `auth.${kind}`,
    idempotencyKey: `${webhookId}${suffix}`,
  });

  if (kind === 'reauthentication') {
    return [message(user.email, renderAuthEmail({ kind, locale, name, code: data.token }))];
  }

  if (kind === 'emailChange') {
    const newEmail = user.new_email ?? '';
    const emails: EmailMessage[] = [];
    // Per Supabase's docs, with "Secure email change" on, `token_hash_new`
    // confirms from the CURRENT address and `token_hash` from the NEW one.
    if (data.token_hash_new) {
      const url = confirmUrl(appUrl, data.token_hash_new, 'email_change', next);
      emails.push(
        message(user.email, renderAuthEmail({ kind, locale, name, url, newEmail }), ':current'),
      );
    }
    if (data.token_hash && newEmail) {
      const url = confirmUrl(appUrl, data.token_hash, 'email_change', next);
      emails.push(
        message(newEmail, renderAuthEmail({ kind, locale, name, url, newEmail }), ':new'),
      );
    }
    if (emails.length === 0) throw new Error('email_change without a token');
    return emails;
  }

  if (!data.token_hash) throw new Error(`${action} without a token hash`);
  const otpType = action === 'invite' ? 'invite' : action;
  const url = confirmUrl(appUrl, data.token_hash, otpType, next);
  return [message(user.email, renderAuthEmail({ kind, locale, name, url }))];
}

export interface EmailHookDeps {
  secret: string | null;
  appUrl: string;
  isProduction: boolean;
  send: (message: EmailMessage) => Promise<SendResult>;
  now?: number;
}

export async function handleEmailHook(
  request: WebhookRequest,
  deps: EmailHookDeps,
): Promise<EmailHookResult> {
  if (!deps.secret) return failure(503, 'Email hook is not configured.');

  let key: Buffer;
  try {
    key = decodeWebhookSecret(deps.secret);
  } catch {
    return failure(503, 'Email hook secret is invalid.');
  }
  if (!verifyWebhook(key, request, { now: deps.now })) return failure(401, 'Invalid signature.');

  let payload: EmailHookPayload;
  try {
    payload = payloadSchema.parse(JSON.parse(request.body));
  } catch {
    return failure(400, 'Malformed payload.');
  }

  let messages: EmailMessage[];
  try {
    messages = buildAuthEmails(payload, deps.appUrl, request.id ?? '');
  } catch (error) {
    return failure(400, (error as Error).message);
  }

  for (const message of messages) {
    // A Telegram account's placeholder address can never receive mail: there
    // is nobody to write to (e.g. the "current address" half of an email change).
    if (isPlaceholderEmail(message.to)) continue;
    const result = await deps.send(message);
    if (result.status === 'failed') return failure(500, 'The email could not be sent.');
    // No provider: in production, tell Supabase so the user sees an error
    // instead of waiting for an email that will never come. In development the
    // dev provider printed the link to the server console.
    if (result.status === 'not_sent' && deps.isProduction) {
      return failure(503, 'Email is not configured.');
    }
  }
  return { status: 200, body: {} };
}
