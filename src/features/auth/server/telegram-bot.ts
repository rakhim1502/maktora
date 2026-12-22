import 'server-only';

import { createTranslator } from 'next-intl';
import en from '@/i18n/messages/en.json';
import uz from '@/i18n/messages/uz.json';
import type { Locale } from '@/i18n/routing';
import { safeEqual } from '@/lib/security/hash';
import type { createAdminClient } from '@/lib/supabase/admin';
import { contactKeyboard, escapeTelegramHtml, REMOVE_KEYBOARD } from '@/lib/telegram/bot';
import { telegramName } from '../telegram-identity';
import {
  CODE_SECONDS,
  codeHash,
  MAX_CODES,
  newCode,
  normalizePhone,
  phoneHash,
} from '../telegram-login';

/**
 * What the Maktora bot does with a message (from the webhook):
 *
 *  - /start <token>: the person came from the site; the request is theirs now,
 *    and the bot asks them to share their contact;
 *  - a contact: it must be their own, and its number must match the one typed
 *    on the site; then the bot sends the code;
 *  - anything else: a short explanation with the site's address.
 *
 * Only private chats with people are answered. The phone number is hashed and
 * compared, never stored or logged.
 */

type Admin = ReturnType<typeof createAdminClient>;

export interface BotUpdate {
  message?: {
    chat?: { id?: number; type?: string };
    from?: {
      id?: number;
      is_bot?: boolean;
      first_name?: string;
      last_name?: string;
      language_code?: string;
    };
    text?: string;
    contact?: {
      phone_number?: string;
      user_id?: number;
      first_name?: string;
      last_name?: string;
    };
  };
}

export interface BotDeps {
  admin: Admin;
  /** Sends one message in the chat (HTML). */
  reply: (chatId: number, html: string, replyMarkup?: object) => Promise<unknown>;
  phoneKey: Buffer | null;
  /** Shown in the welcome message, e.g. maktora.uz */
  siteName: string;
  /** The site's address; with https the welcome carries a button that opens the Mini App. */
  appUrl: string;
  now?: Date;
}

const START = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{16,64}))?\s*$/;

function translator(locale: Locale) {
  return createTranslator({
    locale,
    messages: locale === 'en' ? en : uz,
    namespace: 'telegramBot',
  });
}

export async function handleBotUpdate(update: BotUpdate, deps: BotDeps): Promise<void> {
  const message = update.message;
  const chatId = message?.chat?.id;
  const from = message?.from;
  if (!message || !from?.id || from.is_bot || message.chat?.type !== 'private' || !chatId) return;
  const now = deps.now ?? new Date();
  const fallbackLocale: Locale = from.language_code === 'en' ? 'en' : 'uz';
  const say = (
    locale: Locale,
    key: Parameters<ReturnType<typeof translator>>[0],
    markup?: object,
  ) =>
    deps.reply(
      chatId,
      escapeTelegramHtml(translator(locale)(key, { site: deps.siteName })),
      markup,
    );
  // The welcome opens Maktora right here, as the Mini App.
  const welcome = () => {
    const t = translator(fallbackLocale);
    const button = deps.appUrl.startsWith('https://')
      ? { inline_keyboard: [[{ text: t('openApp'), web_app: { url: `${deps.appUrl}/tg` } }]] }
      : undefined;
    return deps.reply(chatId, escapeTelegramHtml(t('welcome', { site: deps.siteName })), button);
  };

  // ── The person arrives from the site ──
  const start = typeof message.text === 'string' ? START.exec(message.text.trim()) : null;
  if (start) {
    const token = start[1];
    if (!token) return void (await welcome());
    const { data: login } = await deps.admin
      .from('telegram_logins')
      .select('id, telegram_id, locale')
      .eq('start_token', token)
      .is('used_at', null)
      .gt('expires_at', now.toISOString())
      .maybeSingle();
    // Someone else already opened this link: it is not theirs.
    if (!login || (login.telegram_id && login.telegram_id !== from.id)) {
      return void (await say(fallbackLocale, 'expired'));
    }
    const locale: Locale = login.locale === 'en' ? 'en' : 'uz';
    await deps.admin
      .from('telegram_logins')
      .update({ telegram_id: from.id })
      .eq('id', login.id)
      .is('used_at', null);
    // They pressed Start: the bot may write to them again.
    await deps.admin
      .from('telegram_accounts')
      .update({ messages_allowed: true })
      .eq('telegram_id', from.id);
    const t = translator(locale);
    return void (await deps.reply(
      chatId,
      escapeTelegramHtml(t('askContact')),
      contactKeyboard(t('shareButton')),
    ));
  }

  // ── The person shares a contact ──
  const contact = message.contact;
  if (contact) {
    if (contact.user_id !== from.id) return void (await say(fallbackLocale, 'notOwn'));
    const { data: login } = await deps.admin
      .from('telegram_logins')
      .select('id, phone_hash, locale, codes_sent')
      .eq('telegram_id', from.id)
      .is('used_at', null)
      .gt('expires_at', now.toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!login) return void (await say(fallbackLocale, 'noRequest', REMOVE_KEYBOARD));
    const locale: Locale = login.locale === 'en' ? 'en' : 'uz';
    if (!deps.phoneKey) return void (await say(locale, 'unavailable', REMOVE_KEYBOARD));

    const digits = normalizePhone(`+${(contact.phone_number ?? '').replace(/^\+/, '')}`);
    if (!digits || !safeEqual(phoneHash(deps.phoneKey, digits), login.phone_hash)) {
      return void (await say(locale, 'mismatch', REMOVE_KEYBOARD));
    }
    if (login.codes_sent >= MAX_CODES) return void (await say(locale, 'tooMany', REMOVE_KEYBOARD));

    const code = newCode();
    const saved = await deps.admin
      .from('telegram_logins')
      .update({
        code_hash: codeHash(login.id, code),
        code_expires_at: new Date(now.getTime() + CODE_SECONDS * 1000).toISOString(),
        codes_sent: login.codes_sent + 1,
        display_name: telegramName(from.first_name, from.last_name),
      })
      .eq('id', login.id)
      .is('used_at', null);
    if (saved.error) return void (await say(locale, 'unavailable', REMOVE_KEYBOARD));
    const t = translator(locale);
    return void (await deps.reply(
      chatId,
      `${escapeTelegramHtml(t('codeIntro'))} <b>${code}</b>\n\n${escapeTelegramHtml(t('codeBody'))}`,
      REMOVE_KEYBOARD,
    ));
  }

  // ── Anything else ──
  await welcome();
}
