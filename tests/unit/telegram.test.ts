// @vitest-environment node
/**
 * Telegram sign-in and the bot: phone numbers compare as digits with their
 * country code; codes, cookies and the webhook secret are well formed; the
 * bot client sends escaped HTML, recognises a blocked bot and sets its own
 * webhook; placeholder addresses never pass for real ones; the email-add
 * link cannot be forged.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createTelegramProvider,
  ensureWebhook,
  escapeTelegramHtml,
  telegramLetterMessage,
} from '@/lib/telegram/bot';
import {
  isPlaceholderEmail,
  realEmail,
  telegramPlaceholderEmail,
} from '@/features/auth/telegram-identity';
import {
  botStartUrl,
  cleanCode,
  codeHash,
  decodeLoginCookie,
  encodeLoginCookie,
  newCode,
  newLoginSecrets,
  normalizePhone,
  phoneHash,
  phoneKey,
  webhookSecret,
} from '@/features/auth/telegram-login';
import { telegramName } from '@/features/auth/server/telegram-bot';
import {
  EMAIL_ADD_TTL_SECONDS,
  emailAddKey,
  signEmailAdd,
  verifyEmailAdd,
} from '@/features/profiles/email-add-token';
import { letterMessageParts } from '@/lib/email/letter-emails';
import { sha256Hex } from '@/lib/security/hash';

const KEY = Buffer.alloc(32, 7).toString('base64');

describe('phone numbers', () => {
  it('reads the usual ways of writing an Uzbek number as the same digits', () => {
    for (const input of [
      '+998 90 123 45 67',
      '998901234567',
      '90 123-45-67',
      '(90) 1234567',
      '00998901234567',
    ]) {
      expect(normalizePhone(input)).toBe('998901234567');
    }
  });

  it('keeps other countries as written, and refuses what is not a number', () => {
    expect(normalizePhone('+7 912 345 67 89')).toBe('79123456789');
    for (const input of [
      '',
      '12345',
      'abc',
      '+998 90 123 45 67 89 00 11',
      '0901234567',
      42,
      null,
    ]) {
      expect(normalizePhone(input)).toBeNull();
    }
  });

  it('hashes with a key of its own, so the hash says nothing without it', () => {
    const key = phoneKey(KEY)!;
    expect(phoneHash(key, '998901234567')).toMatch(/^[0-9a-f]{64}$/);
    expect(phoneHash(key, '998901234567')).not.toBe(sha256Hex('998901234567'));
    expect(phoneHash(phoneKey(Buffer.alloc(32, 8).toString('base64'))!, '998901234567')).not.toBe(
      phoneHash(key, '998901234567'),
    );
    expect(phoneKey(undefined)).toBeNull();
    expect(phoneKey('short')).toBeNull();
  });
});

describe('sign-in request', () => {
  it('makes fresh, unguessable secrets, storing only a hash of the browser’s', () => {
    const a = newLoginSecrets();
    const b = newLoginSecrets();
    expect(a.secret).not.toBe(b.secret);
    expect(a.browserHash).toBe(sha256Hex(a.secret));
    expect(a.startToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(botStartUrl('maktora_bot', a.startToken)).toBe(
      `https://t.me/maktora_bot?start=${a.startToken}`,
    );
  });

  it('keeps the cookie only when it is well formed', () => {
    const { secret } = newLoginSecrets();
    const id = '11111111-2222-4333-8444-555555555555';
    expect(decodeLoginCookie(encodeLoginCookie(id, secret))).toEqual({ id, secret });
    for (const bad of [
      undefined,
      '',
      'x.y',
      `${id}.short`,
      `${id}.${secret}.extra`,
      `not-an-id.${secret}`,
    ]) {
      expect(decodeLoginCookie(bad)).toBeNull();
    }
  });

  it('makes six-digit codes bound to their request', () => {
    const codes = new Set(Array.from({ length: 50 }, newCode));
    for (const code of codes) expect(code).toMatch(/^\d{6}$/);
    expect(codes.size).toBeGreaterThan(40);
    expect(codeHash('a', '123456')).not.toBe(codeHash('b', '123456'));
    expect(cleanCode(' 123 456 ')).toBe('123456');
    for (const bad of ['12345', '1234567', 'abcdef', 123456, null])
      expect(cleanCode(bad)).toBeNull();
  });

  it('derives the webhook secret from the bot token, in the characters Telegram allows', () => {
    const secret = webhookSecret('7123456789:AAH-throwaway_token_value_1234');
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(webhookSecret('7123456789:AAH-another_token_value_12345')).not.toBe(secret);
  });

  it('takes the person’s name without control characters', () => {
    expect(telegramName('Leyla', 'Karimova')).toBe('Leyla Karimova');
    expect(telegramName('Le\u202Eyla\u0000', undefined)).toBe('Leyla');
    expect(telegramName(undefined, undefined)).toBeNull();
    expect(telegramName('x'.repeat(300))).toHaveLength(128);
  });
});

describe('webhook setup', () => {
  const TOKEN = '7123456789:AAH-throwaway_token_value_1234';
  const URL_ = 'https://maktora.example/api/telegram/webhook';
  const reply = (body: object) => new Response(JSON.stringify(body), { status: 200 });

  it('points the bot at this site with our secret, once', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
      String(url).endsWith('/getWebhookInfo')
        ? reply({ ok: true, result: { url: '' } })
        : reply({ ok: true }),
    );
    expect(await ensureWebhook(TOKEN, URL_, 'secret', fetchImpl as typeof fetch)).toBe(true);
    const set = fetchImpl.mock.calls.find(([url]) => String(url).endsWith('/setWebhook'))!;
    expect(JSON.parse((set[1] as RequestInit).body as string)).toEqual({
      url: URL_,
      secret_token: 'secret',
      allowed_updates: ['message'],
      max_connections: 10,
    });
    // Remembered for this server instance.
    expect(await ensureWebhook(TOKEN, URL_, 'secret', fetchImpl as typeof fetch)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('leaves a webhook that already points here, refuses http, and retries after a failure', async () => {
    const already = vi.fn(async () => reply({ ok: true, result: { url: `${URL_}?a` } }));
    expect(await ensureWebhook(TOKEN, `${URL_}?a`, 's', already as typeof fetch)).toBe(true);
    expect(already).toHaveBeenCalledTimes(1);

    expect(await ensureWebhook(TOKEN, 'http://localhost:3000/api/telegram/webhook', 's')).toBe(
      false,
    );

    const failing = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await ensureWebhook(TOKEN, `${URL_}?b`, 's', failing as typeof fetch)).toBe(false);
    await Promise.resolve();
    expect(await ensureWebhook(TOKEN, `${URL_}?b`, 's', failing as typeof fetch)).toBe(false);
    expect(failing).toHaveBeenCalledTimes(2);
  });
});

describe('placeholder addresses', () => {
  it('derives one from the Telegram id under a domain that can never receive mail', () => {
    expect(telegramPlaceholderEmail('987654321')).toBe('tg-987654321@telegram.maktora.invalid');
    expect(() => telegramPlaceholderEmail('98x')).toThrow();
  });

  it('never passes for a real address', () => {
    expect(isPlaceholderEmail('tg-1@TELEGRAM.maktora.invalid')).toBe(true);
    expect(realEmail('tg-1@telegram.maktora.invalid')).toBeNull();
    expect(realEmail('leyla@example.com')).toBe('leyla@example.com');
    expect(realEmail(null)).toBeNull();
  });
});

describe('the bot', () => {
  const ok = () =>
    vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { message_id: 42 } })));

  it('sends escaped HTML to the person’s chat with one link button', async () => {
    const fetchImpl = ok();
    const bot = createTelegramProvider('1:token', fetchImpl as unknown as typeof fetch);
    const result = await bot.send({
      chatId: '987654321',
      kind: 'letter.opened',
      html: '<b>Leyla</b>',
      button: { text: 'Arxiv', url: 'https://maktora.example/dashboard' },
    });
    expect(result).toEqual({ status: 'sent', provider: 'telegram', providerMessageId: '42' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.telegram.org/bot1:token/sendMessage');
    expect(JSON.parse(String(init.body))).toEqual({
      chat_id: '987654321',
      text: '<b>Leyla</b>',
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: {
        inline_keyboard: [[{ text: 'Arxiv', url: 'https://maktora.example/dashboard' }]],
      },
    });
  });

  it('recognises a blocked bot, and reports other failures without details', async () => {
    const blocked = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked' }),
          { status: 403 },
        ),
    );
    const neverStarted = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error_code: 400,
            description: 'Bad Request: chat not found',
          }),
          { status: 400 },
        ),
    );
    const busy = vi.fn(async () => new Response('{"ok":false,"error_code":429}', { status: 429 }));
    const message = { chatId: '1', kind: 'k', html: 'x' };
    expect(
      await createTelegramProvider('1:t', blocked as unknown as typeof fetch).send(message),
    ).toEqual({ status: 'blocked', provider: 'telegram' });
    expect(
      await createTelegramProvider('1:t', neverStarted as unknown as typeof fetch).send(message),
    ).toEqual({ status: 'blocked', provider: 'telegram' });
    expect(
      await createTelegramProvider('1:t', busy as unknown as typeof fetch).send(message),
    ).toEqual({ status: 'failed', provider: 'telegram', error: 'HTTP 429' });
  });

  it('lays out a letter notice without a word of the letter, names escaped', () => {
    const parts = letterMessageParts({
      kind: 'opened',
      locale: 'uz',
      senderName: 'Amir',
      recipientName: '<Leyla & co>',
      dashboardUrl: 'https://maktora.example/dashboard',
    });
    const message = telegramLetterMessage(parts);
    expect(message.html).toContain('&lt;Leyla &amp; co&gt;');
    expect(message.html).not.toContain('<Leyla');
    expect(message.html.startsWith('<b>')).toBe(true);
    expect(message.button).toEqual({
      text: parts.action.label,
      url: 'https://maktora.example/dashboard',
    });
  });

  it('puts a non-https address in the text, since Telegram refuses such buttons', () => {
    const message = telegramLetterMessage({
      heading: 'H',
      paragraphs: ['P'],
      action: { label: 'Open', url: 'http://localhost:3000/dashboard' },
    });
    expect(message.button).toBeUndefined();
    expect(message.html).toContain('http://localhost:3000/dashboard');
  });

  it('escapes only what Telegram HTML needs', () => {
    expect(escapeTelegramHtml('a < b & c > d "e"')).toBe('a &lt; b &amp; c &gt; d "e"');
  });
});

describe('email-add link', () => {
  const key = emailAddKey(Buffer.alloc(32, 7).toString('base64'))!;
  const input = { userId: 'u1', email: 'leyla@example.com', locale: 'en' as const };

  it('carries the account, address and language back', () => {
    expect(verifyEmailAdd(key, signEmailAdd(key, input))).toEqual(input);
  });

  it('refuses a changed address, another key, or garbage', () => {
    const signed = signEmailAdd(key, input);
    const [body, sig] = signed.split('.');
    const forged = Buffer.from(
      Buffer.from(body!, 'base64url').toString().replace('leyla', 'mallory'),
    ).toString('base64url');
    expect(verifyEmailAdd(key, `${forged}.${sig}`)).toBeNull();
    const other = emailAddKey(Buffer.alloc(32, 8).toString('base64'))!;
    expect(verifyEmailAdd(other, signed)).toBeNull();
    expect(verifyEmailAdd(key, 'x')).toBeNull();
    expect(verifyEmailAdd(key, 42)).toBeNull();
  });

  it('expires after a day', () => {
    const issued = new Date('2026-12-22T10:00:00Z');
    const signed = signEmailAdd(key, input, issued);
    const later = new Date(issued.getTime() + (EMAIL_ADD_TTL_SECONDS + 1) * 1000);
    expect(verifyEmailAdd(key, signed, later)).toBeNull();
  });

  it('needs the link key', () => {
    expect(emailAddKey('')).toBeNull();
    expect(emailAddKey('short')).toBeNull();
  });
});
