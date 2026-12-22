import 'server-only';

import { getTelegramBotConfig } from '@/lib/env';
import type { NotificationProvider, SendResult, TelegramMessage } from '@/lib/notifications/types';

/**
 * The Maktora bot, through the Bot API (sendMessage). A person who signed in
 * with Telegram and allowed the bot to write (telegram:bot_access), or who
 * pressed Start in the bot, can be messaged in their private chat, whose id
 * is their Telegram user id.
 *
 * The bot token is part of the request address, so nothing about a request
 * (address, body, Telegram's description) is ever logged or returned.
 */

const API = 'https://api.telegram.org';

/** Escapes text for Telegram's HTML parse mode. */
export function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

interface BotResponse {
  ok?: boolean;
  error_code?: number;
  description?: string;
  result?: { message_id?: number };
}

/** 403: blocked, deactivated, or the bot may not start the chat. 400 "chat not found": never started. */
function isUnreachable(status: number, body: BotResponse): boolean {
  if (status === 403 || body.error_code === 403) return true;
  return (
    (status === 400 || body.error_code === 400) && /chat not found/i.test(body.description ?? '')
  );
}

export function createTelegramProvider(
  token: string,
  fetchImpl: typeof fetch = fetch,
): NotificationProvider<'telegram'> {
  return {
    channel: 'telegram',
    name: 'telegram',
    async send(message: TelegramMessage): Promise<SendResult> {
      const button =
        message.button && /^https:\/\//.test(message.button.url)
          ? { inline_keyboard: [[{ text: message.button.text, url: message.button.url }]] }
          : undefined;
      try {
        const response = await fetchImpl(`${API}/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            chat_id: message.chatId,
            text: message.html,
            parse_mode: 'HTML',
            link_preview_options: { is_disabled: true },
            ...(button ? { reply_markup: button } : {}),
          }),
          signal: AbortSignal.timeout(10_000),
          cache: 'no-store',
        });
        const body = (await response.json().catch(() => ({}))) as BotResponse;
        if (response.ok && body.ok) {
          const id = body.result?.message_id;
          return {
            status: 'sent',
            provider: 'telegram',
            providerMessageId: id ? String(id) : null,
          };
        }
        if (isUnreachable(response.status, body))
          return { status: 'blocked', provider: 'telegram' };
        return { status: 'failed', provider: 'telegram', error: `HTTP ${response.status}` };
      } catch (error) {
        return { status: 'failed', provider: 'telegram', error: (error as Error).name };
      }
    },
  };
}

/** The configured bot, or a provider that honestly sends nothing. */
export function getTelegramProvider(): NotificationProvider<'telegram'> {
  const config = getTelegramBotConfig();
  if (config) return createTelegramProvider(config.token);
  return {
    channel: 'telegram',
    name: 'none',
    send: async () => ({ status: 'not_sent', provider: 'none', reason: 'not_configured' }),
  };
}

/** A letter notification as a short Telegram message: heading, body, one button. */
export function telegramLetterMessage(parts: {
  heading: string;
  paragraphs: string[];
  action: { label: string; url: string };
}): Pick<TelegramMessage, 'html' | 'button'> {
  const lines = [
    `<b>${escapeTelegramHtml(parts.heading)}</b>`,
    ...parts.paragraphs.map(escapeTelegramHtml),
  ];
  const https = /^https:\/\//.test(parts.action.url);
  return {
    // Without https (local development) Telegram refuses a button: the address goes in the text.
    html: https
      ? lines.join('\n\n')
      : [...lines, escapeTelegramHtml(parts.action.url)].join('\n\n'),
    button: https ? { text: parts.action.label, url: parts.action.url } : undefined,
  };
}
