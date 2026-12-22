import 'server-only';

import { getTelegramBotConfig } from '@/lib/env';
import type { NotificationProvider, SendResult, TelegramMessage } from '@/lib/notifications/types';

/**
 * The Maktora bot, through the Bot API. A person who pressed Start in the bot
 * (every Telegram sign-in does) can be messaged in their private chat, whose
 * id is their Telegram user id.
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
          ? {
              inline_keyboard: [
                [
                  message.button.webApp
                    ? { text: message.button.text, web_app: { url: message.button.url } }
                    : { text: message.button.text, url: message.button.url },
                ],
              ],
            }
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

/** The Mini App's address on this site, opening `target` (a page of the same site) once signed in. */
export function miniAppUrl(target: string): string {
  const url = new URL(target);
  const next = url.pathname + url.search;
  return next === '/' ? `${url.origin}/tg` : `${url.origin}/tg?next=${encodeURIComponent(next)}`;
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
    // The button opens the page inside Telegram, as the Mini App (signed in there).
    button: https
      ? { text: parts.action.label, url: miniAppUrl(parts.action.url), webApp: true }
      : undefined,
  };
}

// ── Talking to people in the bot (sign-in) ───────────────────────────────────

/** A keyboard under the message: one button that shares the person's own contact. */
export function contactKeyboard(label: string) {
  return {
    keyboard: [[{ text: label, request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
    is_persistent: false,
  };
}

export const REMOVE_KEYBOARD = { remove_keyboard: true } as const;

/** One message in a chat. Resolves to whether Telegram took it; never throws. */
export async function sendBotMessage(
  token: string,
  chatId: number | string,
  html: string,
  replyMarkup?: object,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(`${API}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: html,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    return response.ok;
  } catch {
    return false;
  }
}

const ensured = new Map<string, Promise<boolean>>();

/**
 * The bot's setup, done by the site itself (on start, and before a sign-in):
 * the webhook (see ensureWebhook) and the menu button that opens the Maktora
 * Mini App at `<appUrl>/tg`. Only for an https address.
 */
export async function ensureBotSetup(
  token: string,
  appUrl: string,
  secret: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const hooked = await ensureWebhook(token, `${appUrl}/api/telegram/webhook`, secret, fetchImpl);
  if (hooked) await ensureMenuButton(token, `${appUrl}/tg`, fetchImpl);
  return hooked;
}

const menus = new Map<string, Promise<boolean>>();

/** The "Maktora" button beside the message field opens the Mini App. */
export function ensureMenuButton(
  token: string,
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!url.startsWith('https://')) return Promise.resolve(false);
  const key = `${token}|${url}`;
  const known = menus.get(key);
  if (known) return known;
  const attempt = (async () => {
    try {
      const call = (method: string, body: object) =>
        fetchImpl(`${API}/bot${token}/${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
          cache: 'no-store',
        }).then(
          async (r) =>
            (await r.json().catch(() => ({}))) as {
              ok?: boolean;
              result?: { type?: string; web_app?: { url?: string } };
            },
        );
      const current = await call('getChatMenuButton', {});
      if (current.ok && current.result?.type === 'web_app' && current.result.web_app?.url === url)
        return true;
      const set = await call('setChatMenuButton', {
        menu_button: { type: 'web_app', text: 'Maktora', web_app: { url } },
      });
      return Boolean(set.ok);
    } catch {
      return false;
    }
  })();
  menus.set(key, attempt);
  void attempt.then((ok) => {
    if (!ok) menus.delete(key);
  });
  return attempt;
}

/**
 * Makes Telegram send the bot's messages to this site: sets the webhook if it
 * points elsewhere. Done on the first sign-in a server instance handles, so
 * there is nothing to set up by hand. Telegram accepts only https addresses.
 */
export function ensureWebhook(
  token: string,
  url: string,
  secret: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!url.startsWith('https://')) return Promise.resolve(false);
  const key = `${token}|${url}`;
  const known = ensured.get(key);
  if (known) return known;
  const call = (method: string, body?: object) =>
    fetchImpl(`${API}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    }).then(
      async (r) =>
        (await r.json().catch(() => ({}))) as { ok?: boolean; result?: { url?: string } },
    );

  const attempt = (async () => {
    try {
      const info = await call('getWebhookInfo');
      if (info.ok && info.result?.url === url) return true;
      const set = await call('setWebhook', {
        url,
        secret_token: secret,
        allowed_updates: ['message'],
        max_connections: 10,
      });
      return Boolean(set.ok);
    } catch {
      return false;
    }
  })();
  ensured.set(key, attempt);
  // Only a success is remembered: a failure is tried again next time.
  void attempt.then((ok) => {
    if (!ok) ensured.delete(key);
  });
  return attempt;
}
