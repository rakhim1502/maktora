// @vitest-environment node
/**
 * Telegram sign-in and the bot: the ID token is trusted only when Telegram
 * signed it for our bot recently; the PKCE values are fresh and correct; the
 * bot client sends escaped HTML and recognises a blocked bot; placeholder
 * addresses never pass for real ones; the email-add link cannot be forged.
 */
import { createHash } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type JWK } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  authorizeUrl,
  createPkce,
  exchangeCode,
  TELEGRAM_ISSUER,
  verifyIdToken,
} from '@/lib/telegram/oidc';
import {
  createTelegramProvider,
  escapeTelegramHtml,
  telegramLetterMessage,
} from '@/lib/telegram/bot';
import {
  isPlaceholderEmail,
  realEmail,
  telegramPlaceholderEmail,
} from '@/features/auth/telegram-identity';
import { decodeFlow, encodeFlow } from '@/features/auth/server/telegram';
import {
  EMAIL_ADD_TTL_SECONDS,
  emailAddKey,
  signEmailAdd,
  verifyEmailAdd,
} from '@/features/profiles/email-add-token';
import { letterMessageParts } from '@/lib/email/letter-emails';

const BOT_ID = '7123456789';
let privateKey: CryptoKey;
let otherKey: CryptoKey;
let keys: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };
  keys = createLocalJWKSet({ keys: [jwk] });
});

function token(
  claims: Record<string, unknown>,
  options: { key?: CryptoKey; iss?: string; aud?: string; iat?: number; exp?: number } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ id: 987654321, name: 'Leyla Karimova', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(options.iss ?? TELEGRAM_ISSUER)
    .setAudience(options.aud ?? BOT_ID)
    .setSubject('1234123412341234123')
    .setIssuedAt(options.iat ?? now)
    .setExpirationTime(options.exp ?? now + 3600)
    .sign(options.key ?? privateKey);
}

describe('ID token', () => {
  it('gives the Telegram id and name from a token Telegram signed for our bot', async () => {
    expect(await verifyIdToken(await token({}), BOT_ID, keys)).toEqual({
      telegramId: '987654321',
      name: 'Leyla Karimova',
    });
  });

  it('refuses a token signed with another key', async () => {
    expect(await verifyIdToken(await token({}, { key: otherKey }), BOT_ID, keys)).toBeNull();
  });

  it('refuses a token for another bot or from another issuer', async () => {
    expect(await verifyIdToken(await token({}, { aud: '1111' }), BOT_ID, keys)).toBeNull();
    expect(
      await verifyIdToken(await token({}, { iss: 'https://evil.example' }), BOT_ID, keys),
    ).toBeNull();
  });

  it('refuses an expired token, or one issued long ago', async () => {
    const now = Math.floor(Date.now() / 1000);
    expect(
      await verifyIdToken(await token({}, { iat: now - 7200, exp: now - 3600 }), BOT_ID, keys),
    ).toBeNull();
    expect(
      await verifyIdToken(await token({}, { iat: now - 3000, exp: now + 600 }), BOT_ID, keys),
    ).toBeNull();
  });

  it('refuses a token without a usable Telegram id', async () => {
    expect(await verifyIdToken(await token({ id: undefined }), BOT_ID, keys)).toBeNull();
    expect(await verifyIdToken(await token({ id: '12a' }), BOT_ID, keys)).toBeNull();
    expect(await verifyIdToken(await token({ id: -5 }), BOT_ID, keys)).toBeNull();
  });

  it('cleans the name and falls back to given and family names', async () => {
    const odd = await verifyIdToken(
      await token({ name: '  Amir\u200b \n Karimov\u0007 ' }),
      BOT_ID,
      keys,
    );
    expect(odd?.name).toBe('Amir Karimov');
    const parts = await verifyIdToken(
      await token({ name: undefined, given_name: 'Amir', family_name: 'Karimov' }),
      BOT_ID,
      keys,
    );
    expect(parts?.name).toBe('Amir Karimov');
    const none = await verifyIdToken(await token({ name: '' }), BOT_ID, keys);
    expect(none?.name).toBeNull();
  });

  it('refuses garbage', async () => {
    expect(await verifyIdToken('not.a.token', BOT_ID, keys)).toBeNull();
  });
});

describe('authorization request', () => {
  it('makes fresh state and verifier, with the S256 challenge of the verifier', () => {
    const a = createPkce();
    const b = createPkce();
    expect(a.state).not.toBe(b.state);
    expect(a.verifier).not.toBe(b.verifier);
    expect(a.verifier).toMatch(/^[\w-]{43}$/u);
    expect(a.challenge).toBe(createHash('sha256').update(a.verifier).digest('base64url'));
  });

  it('asks Telegram for the code with PKCE and only the scopes we need', () => {
    const url = new URL(
      authorizeUrl({
        clientId: BOT_ID,
        redirectUri: 'https://maktora.example/api/auth/telegram/callback',
        state: 's',
        challenge: 'c',
      }),
    );
    expect(url.origin + url.pathname).toBe('https://oauth.telegram.org/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: BOT_ID,
      redirect_uri: 'https://maktora.example/api/auth/telegram/callback',
      response_type: 'code',
      scope: 'openid profile telegram:bot_access',
      state: 's',
      code_challenge: 'c',
      code_challenge_method: 'S256',
    });
  });

  it('exchanges the code with the secret and verifier, and returns only the ID token', async () => {
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      void init;
      return new Response(JSON.stringify({ access_token: 'a', id_token: 'header.body.sig' }), {
        status: 200,
      });
    });
    const id = await exchangeCode({
      clientId: BOT_ID,
      clientSecret: 'shh',
      code: 'the-code',
      redirectUri: 'https://maktora.example/cb',
      verifier: 'v',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(id).toBe('header.body.sig');
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://oauth.telegram.org/token');
    expect((init!.headers as Record<string, string>).authorization).toBe(
      `Basic ${Buffer.from(`${BOT_ID}:shh`).toString('base64')}`,
    );
    expect(Object.fromEntries(new URLSearchParams(String(init!.body)))).toEqual({
      grant_type: 'authorization_code',
      code: 'the-code',
      redirect_uri: 'https://maktora.example/cb',
      client_id: BOT_ID,
      code_verifier: 'v',
    });
  });

  it('returns nothing when Telegram refuses the code or is unreachable', async () => {
    const refused = vi.fn(async () => new Response('{"error":"invalid_grant"}', { status: 400 }));
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    for (const fetchImpl of [refused, down]) {
      expect(
        await exchangeCode({
          clientId: BOT_ID,
          clientSecret: 's',
          code: 'c',
          redirectUri: 'https://x.example/cb',
          verifier: 'v',
          fetchImpl: fetchImpl as unknown as typeof fetch,
        }),
      ).toBeNull();
    }
  });

  it('keeps the round-trip state only when it is well formed', () => {
    const flow = {
      state: 's',
      verifier: 'v',
      intent: 'signIn' as const,
      userId: null,
      next: '/dashboard',
      locale: 'uz' as const,
    };
    expect(decodeFlow(encodeFlow(flow))).toEqual(flow);
    expect(decodeFlow(undefined)).toBeNull();
    expect(decodeFlow('not-json')).toBeNull();
    expect(decodeFlow(encodeFlow({ ...flow, intent: 'admin' as never }))).toBeNull();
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
