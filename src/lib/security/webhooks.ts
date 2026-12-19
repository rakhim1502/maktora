import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Standard Webhooks signature check (https://www.standardwebhooks.com), the
 * scheme Supabase Auth hooks and Resend use.
 *
 *   signed content = `${webhook-id}.${webhook-timestamp}.${raw body}`
 *   signature      = base64(HMAC-SHA256(secret, signed content))
 *   header         = space-separated "v1,<signature>" entries
 *
 * The timestamp must be within `toleranceSeconds` of now, which stops replays
 * of old deliveries.
 */

export interface WebhookRequest {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
}

/** Accepts "v1,whsec_<base64>", "whsec_<base64>" or bare base64. */
export function decodeWebhookSecret(secret: string): Buffer {
  const base64 = secret
    .trim()
    .replace(/^v1,/, '')
    .replace(/^whsec_/, '');
  const key = Buffer.from(base64, 'base64');
  if (key.length < 16) throw new Error('Webhook secret is missing or too short.');
  return key;
}

export function signWebhook(key: Buffer, id: string, timestamp: string, body: string): string {
  return createHmac('sha256', key).update(`${id}.${timestamp}.${body}`, 'utf8').digest('base64');
}

export function verifyWebhook(
  key: Buffer,
  request: WebhookRequest,
  { now = Date.now(), toleranceSeconds = 300 }: { now?: number; toleranceSeconds?: number } = {},
): boolean {
  const { id, timestamp, signature, body } = request;
  if (!id || !timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > toleranceSeconds) return false;

  const expected = Buffer.from(signWebhook(key, id, timestamp, body), 'base64');
  return signature.split(' ').some((entry) => {
    const [version, value] = entry.split(',');
    if (version !== 'v1' || !value) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
