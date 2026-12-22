/**
 * Accounts made with Telegram.
 *
 * Telegram gives no email address, and Supabase Auth keys an account on one,
 * so such an account gets a placeholder under the reserved `.invalid` domain
 * (RFC 2606): it can never receive mail, and nothing is ever sent to it. The
 * account is found by its Telegram id (`telegram_accounts`), never by this
 * address. Anything shown to people treats it as "no email".
 */

export const TELEGRAM_EMAIL_DOMAIN = 'telegram.maktora.invalid';

/** The placeholder address for a Telegram user id (digits only). */
export function telegramPlaceholderEmail(telegramId: string): string {
  if (!/^\d{1,20}$/.test(telegramId)) throw new Error('Not a Telegram user id.');
  return `tg-${telegramId}@${TELEGRAM_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string | null | undefined): boolean {
  return typeof email === 'string' && email.toLowerCase().endsWith(`@${TELEGRAM_EMAIL_DOMAIN}`);
}

/** The address to show or write to: `null` for none or the placeholder. */
export function realEmail(email: string | null | undefined): string | null {
  return email && !isPlaceholderEmail(email) ? email : null;
}

/** Who Telegram says the person is: their numeric id (as text) and display name. */
export interface TelegramIdentity {
  telegramId: string;
  name: string | null;
}

/** First and last name, without control characters, at most 128 characters. */
export function telegramName(first?: string, last?: string): string | null {
  const name = [first, last]
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, 128);
  return name || null;
}
