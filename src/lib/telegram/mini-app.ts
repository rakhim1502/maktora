import 'server-only';

import { createHmac } from 'node:crypto';
import { telegramName, type TelegramIdentity } from '@/features/auth/telegram-identity';
import { safeEqual } from '@/lib/security/hash';

/**
 * The Maktora Mini App: Telegram opens /tg with "init data" (who the person
 * is, signed with a key derived from the bot token). Following Telegram's
 * documented check (core.telegram.org/bots/webapps, "Validating data received
 * via the Mini App"): every field but `hash`, sorted and joined as
 * `key=value` lines, HMAC-SHA256'd with HMAC-SHA256("WebAppData", token).
 */

/** Init data older than this is refused (it is made fresh at each launch). */
export const INIT_DATA_MAX_AGE_SECONDS = 24 * 60 * 60;

export interface MiniAppLaunch extends TelegramIdentity {
  /** `startapp` parameter of a t.me/<bot>/<app> link, if any. */
  startParam: string | null;
}

export function initDataHash(fields: [string, string][], botToken: string): string {
  const checkString = fields
    .filter(([key]) => key !== 'hash')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  return createHmac('sha256', secret).update(checkString).digest('hex');
}

/** Who opened the Mini App, or null if the data was not signed for our bot, or is old. */
export function verifyInitData(
  initData: unknown,
  botToken: string,
  now: Date = new Date(),
  maxAgeSeconds = INIT_DATA_MAX_AGE_SECONDS,
): MiniAppLaunch | null {
  if (typeof initData !== 'string' || initData.length === 0 || initData.length > 4096) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  const fields = [...params.entries()];
  // A repeated field would make the check string ambiguous.
  if (new Set(fields.map(([key]) => key)).size !== fields.length) return null;
  if (!safeEqual(initDataHash(fields, botToken), hash)) return null;

  const authDate = Number(params.get('auth_date'));
  const age = now.getTime() / 1000 - authDate;
  if (!Number.isFinite(authDate) || age > maxAgeSeconds || age < -60) return null;

  try {
    const user = JSON.parse(params.get('user') ?? 'null') as {
      id?: unknown;
      first_name?: unknown;
      last_name?: unknown;
    } | null;
    if (!user || typeof user.id !== 'number' || !Number.isSafeInteger(user.id) || user.id <= 0)
      return null;
    const start = params.get('start_param');
    return {
      telegramId: String(user.id),
      name: telegramName(
        typeof user.first_name === 'string' ? user.first_name : undefined,
        typeof user.last_name === 'string' ? user.last_name : undefined,
      ),
      startParam: start && /^[\w-]{1,512}$/.test(start) ? start : null,
    };
  } catch {
    return null;
  }
}
