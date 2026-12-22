// @vitest-environment node
/**
 * Telegram against recording stand-ins for Supabase, Telegram and the bot:
 *
 *  - notifications go to the channel the sender chose, fall back once when
 *    the bot is refused (and remember it), and never to a placeholder;
 *  - sign-in: the phone number makes a request whose secret only this
 *    browser holds; the bot gives a code only to the person whose own
 *    contact matches that number; the code works once, in that browser,
 *    within its tries, and signs in (or makes) the account for that
 *    Telegram id; linking goes only to the account that asked;
 *  - the webhook answers only Telegram (our secret header).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';
import { codeHash, phoneHash, phoneKey, webhookSecret } from '@/features/auth/telegram-login';
import { sha256Hex } from '@/lib/security/hash';

const OWNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LOGIN = '11111111-2222-4333-8444-555555555555';
const TG = 987654321;
const PLACEHOLDER = `tg-${TG}@telegram.maktora.invalid`;
const KEY = Buffer.alloc(32, 7).toString('base64');
const BOT_TOKEN = '7123456789:AAH-throwaway_token_value_1234';
const SECRET = 'S'.repeat(43);

const state = {
  admin: null as unknown as FakeSupabase,
  server: null as unknown as FakeSupabase,
  user: null as { id: string; email: string | null } | null,
  cookie: undefined as string | undefined,
  rateLimited: false,
  hooked: true,
  aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
};
const sent = vi.hoisted(() => ({
  email: vi.fn(),
  bot: vi.fn(),
  log: vi.fn(async () => undefined),
  chat: vi.fn(async () => true),
  hook: vi.fn(),
}));
const jar = vi.hoisted(() => ({ set: vi.fn() }));
const redirects = vi.hoisted(() => ({ next: vi.fn() }));

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.admin.client }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => state.server.client,
}));
vi.mock('@/lib/auth/session', () => ({ getCurrentUser: async () => state.user }));
vi.mock('@/features/security/server/rate-limit', () => ({
  RATE_LIMITS: new Proxy({}, { get: (_t, name) => ({ name }) }),
  checkRateLimit: async () => !state.rateLimited,
  clientIp: async () => '203.0.113.9',
}));
vi.mock('@/features/notifications/server/send-email', () => ({
  sendEmail: sent.email,
  logSend: sent.log,
  telegramHash: (id: string) => `hash:${id}`,
}));
vi.mock('@/lib/telegram/bot', async (original) => ({
  ...(await original<typeof import('@/lib/telegram/bot')>()),
  getTelegramProvider: () => ({ channel: 'telegram', name: 'telegram', send: sent.bot }),
  sendBotMessage: sent.chat,
  ensureBotSetup: async (...args: unknown[]) => {
    sent.hook(...args);
    return state.hooked;
  },
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (state.cookie === undefined ? undefined : { name, value: state.cookie }),
    set: jar.set,
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    redirects.next(to);
    throw new Error('NEXT_REDIRECT');
  },
}));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'uz' }));
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({
    href,
    locale,
  }: {
    href: string | { pathname: string; query?: Record<string, string> };
    locale: string;
  }) => {
    const path =
      typeof href === 'string'
        ? href
        : `${href.pathname}${href.query ? `?${new URLSearchParams(href.query)}` : ''}`;
    return locale === 'en' ? `/en${path}` : path;
  },
}));

const { notifyOwner } = await import('@/features/notifications/server/notify-owner');
const actions = await import('@/features/auth/server/telegram-actions');
const { handleBotUpdate } = await import('@/features/auth/server/telegram-bot');
const { initDataHash } = await import('@/lib/telegram/mini-app');
const { POST: webhook } = await import('@/app/api/telegram/webhook/route');

const opened = {
  kind: 'opened' as const,
  locale: 'uz' as const,
  senderName: 'Amir',
  recipientName: 'Leyla',
  dashboardUrl: 'https://maktora.example/dashboard',
};

const authAdmin = () =>
  state.admin.client.auth.admin as unknown as Record<string, ReturnType<typeof vi.fn>>;
const serverAuth = () =>
  state.server.client.auth as unknown as Record<string, ReturnType<typeof vi.fn>>;
const key = () => phoneKey(KEY)!;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', KEY);
  vi.stubEnv('TELEGRAM_BOT_TOKEN', BOT_TOKEN);
  vi.stubEnv('TELEGRAM_BOT_USERNAME', 'maktora_bot');
  state.admin = fakeSupabase();
  state.server = fakeSupabase();
  state.user = null;
  state.cookie = undefined;
  state.rateLimited = false;
  state.hooked = true;
  state.aal = { currentLevel: 'aal1', nextLevel: 'aal1' };
  vi.clearAllMocks();
  sent.email.mockResolvedValue({ status: 'sent', provider: 'resend', providerMessageId: 'e1' });
  sent.bot.mockResolvedValue({ status: 'sent', provider: 'telegram', providerMessageId: '7' });
  Object.assign(state.admin.client.auth.admin, {
    createUser: vi.fn(async () => ({ data: { user: { id: OWNER } }, error: null })),
    deleteUser: vi.fn(async () => ({ data: {}, error: null })),
    generateLink: vi.fn(async () => ({
      data: { user: { id: OWNER }, properties: { hashed_token: 'hashed' } },
      error: null,
    })),
  });
  Object.assign(state.server.client.auth, {
    verifyOtp: vi.fn(async () => ({ data: {}, error: null })),
    mfa: { getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: state.aal, error: null })) },
  });
});
afterEach(() => vi.unstubAllEnvs());

describe('notifying the sender', () => {
  it('uses the chosen channel: Telegram, and nothing else when it goes through', async () => {
    state.admin.users.set(OWNER, { id: OWNER, email: 'amir@example.com' });
    state.admin.respond('profiles:select', ok({ notify_channel: 'telegram' }));
    state.admin.respond(
      'telegram_accounts:select',
      ok({ telegram_id: Number(TG), messages_allowed: true }),
    );
    const result = await notifyOwner(state.admin.client as never, OWNER, 'letter.opened', opened);
    expect(result.channel).toBe('telegram');
    expect(sent.bot).toHaveBeenCalledWith(
      expect.objectContaining({ chatId: String(TG), kind: 'letter.opened' }),
    );
    expect(sent.email).not.toHaveBeenCalled();
    expect(sent.log).toHaveBeenCalledWith(
      'telegram',
      'letter.opened',
      `hash:${TG}`,
      expect.anything(),
    );
  });

  it('falls back to email once when the bot is refused, and remembers the refusal', async () => {
    state.admin.users.set(OWNER, { id: OWNER, email: 'amir@example.com' });
    state.admin.respond('profiles:select', ok({ notify_channel: 'telegram' }));
    state.admin.respond(
      'telegram_accounts:select',
      ok({ telegram_id: Number(TG), messages_allowed: true }),
    );
    sent.bot.mockResolvedValue({ status: 'blocked', provider: 'telegram' });
    const result = await notifyOwner(state.admin.client as never, OWNER, 'letter.opened', opened);
    expect(result.channel).toBe('email');
    expect(sent.email).toHaveBeenCalledTimes(1);
    expect(sent.email).toHaveBeenCalledWith(expect.objectContaining({ to: 'amir@example.com' }));
    const [refusal] = state.admin.find('telegram_accounts', 'update');
    expect(refusal!.payload).toEqual({ messages_allowed: false });
  });

  it('uses email first when that is the choice', async () => {
    state.admin.users.set(OWNER, { id: OWNER, email: 'amir@example.com' });
    state.admin.respond('profiles:select', ok({ notify_channel: 'email' }));
    state.admin.respond(
      'telegram_accounts:select',
      ok({ telegram_id: Number(TG), messages_allowed: true }),
    );
    await notifyOwner(state.admin.client as never, OWNER, 'letter.opened', opened);
    expect(sent.email).toHaveBeenCalledTimes(1);
    expect(sent.bot).not.toHaveBeenCalled();
  });

  it('never writes to a placeholder address, and skips a bot it may not use', async () => {
    state.admin.users.set(OWNER, { id: OWNER, email: PLACEHOLDER });
    state.admin.respond('profiles:select', ok({ notify_channel: 'email' }));
    state.admin.respond(
      'telegram_accounts:select',
      ok({ telegram_id: Number(TG), messages_allowed: false }),
    );
    const result = await notifyOwner(state.admin.client as never, OWNER, 'letter.opened', opened);
    expect(result).toEqual({ channel: null, result: null });
    expect(sent.email).not.toHaveBeenCalled();
    expect(sent.bot).not.toHaveBeenCalled();
  });
});

describe('signing in, step 1: the phone number', () => {
  it('makes a request holding only hashes, gives the browser its secret, and the bot link', async () => {
    state.admin.respond('telegram_logins:insert', ok({ id: LOGIN }));
    const result = await actions.startTelegramLoginAction('signIn', '+998 90 123 45 67', '/create');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const [insert] = state.admin.find('telegram_logins', 'insert');
    const row = insert!.payload as Record<string, string>;
    expect(row).toMatchObject({
      phone_hash: phoneHash(key(), '998901234567'),
      intent: 'signIn',
      user_id: null,
      next_path: '/create',
      locale: 'uz',
    });
    expect(JSON.stringify(row)).not.toContain('901234567');
    expect(result.botUrl).toBe(`https://t.me/maktora_bot?start=${row.start_token}`);

    const [name, value, options] = jar.set.mock.calls[0]!;
    expect(name).toBe('mk_tgl');
    const [id, secret] = (value as string).split('.');
    expect(id).toBe(LOGIN);
    expect(sha256Hex(secret!)).toBe(row.browser_hash);
    expect(options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    // Telegram is told where to send what people write to the bot.
    expect(sent.hook).toHaveBeenCalledWith(
      BOT_TOKEN,
      'https://maktora.example',
      webhookSecret(BOT_TOKEN),
    );
  });

  it('refuses a number that is not one, and too many tries', async () => {
    expect(await actions.startTelegramLoginAction('signIn', '12')).toEqual({
      ok: false,
      code: 'invalidPhone',
    });
    state.rateLimited = true;
    expect(await actions.startTelegramLoginAction('signIn', '+998901234567')).toEqual({
      ok: false,
      code: 'rateLimited',
    });
    expect(state.admin.find('telegram_logins', 'insert')).toHaveLength(0);
  });

  it('is unavailable without the bot, the key, or a webhook Telegram accepted', async () => {
    vi.stubEnv('TELEGRAM_BOT_USERNAME', '');
    expect((await actions.startTelegramLoginAction('signIn', '+998901234567')).ok).toBe(false);
    vi.stubEnv('TELEGRAM_BOT_USERNAME', 'maktora_bot');
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', '');
    expect(await actions.startTelegramLoginAction('signIn', '+998901234567')).toEqual({
      ok: false,
      code: 'unavailable',
    });
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', KEY);
    state.hooked = false;
    expect(await actions.startTelegramLoginAction('signIn', '+998901234567')).toEqual({
      ok: false,
      code: 'unavailable',
    });
  });

  it('links only for a signed-in account, and returns to its settings', async () => {
    expect(await actions.startTelegramLoginAction('link', '+998901234567')).toEqual({
      ok: false,
      code: 'sessionExpired',
    });
    state.user = { id: OWNER, email: 'amir@example.com' };
    state.admin.respond('telegram_logins:insert', ok({ id: LOGIN }));
    expect((await actions.startTelegramLoginAction('link', '+998901234567')).ok).toBe(true);
    expect(state.admin.find('telegram_logins', 'insert')[0]!.payload).toMatchObject({
      intent: 'link',
      user_id: OWNER,
      next_path: '/settings/account',
    });
  });
});

describe('the bot', () => {
  const chat = (message: Record<string, unknown>) => ({
    message: {
      chat: { id: TG, type: 'private' },
      from: { id: TG, first_name: 'Leyla' },
      ...message,
    },
  });
  const deps = () => ({
    admin: state.admin.client as never,
    reply: sent.chat,
    phoneKey: key(),
    siteName: 'maktora.example',
    appUrl: 'https://maktora.example',
  });
  const lastReply = () => sent.chat.mock.calls.at(-1) as unknown as [number, string, object?];

  it('takes the request for the person who opened the link and asks for their contact', async () => {
    state.admin.respond(
      'telegram_logins:select',
      ok({ id: LOGIN, telegram_id: null, locale: 'uz' }),
    );
    await handleBotUpdate(chat({ text: '/start AbCdEfGhIjKlMnOpQrStUvWx' }), deps());
    const [claim] = state.admin.find('telegram_logins', 'update');
    expect(claim!.payload).toEqual({ telegram_id: TG });
    expect(claim!.filters).toContainEqual(['eq', 'id', LOGIN]);
    const [to, html, keyboard] = lastReply();
    expect(to).toBe(TG);
    expect(html).toContain('telefon raqamingizni tasdiqlang');
    expect(keyboard).toMatchObject({ keyboard: [[{ request_contact: true }]] });
  });

  it('will not hand a link someone else opened to a second person', async () => {
    state.admin.respond(
      'telegram_logins:select',
      ok({ id: LOGIN, telegram_id: 111, locale: 'uz' }),
    );
    await handleBotUpdate(chat({ text: '/start AbCdEfGhIjKlMnOpQrStUvWx' }), deps());
    expect(state.admin.find('telegram_logins', 'update')).toHaveLength(0);
    expect(lastReply()[1]).toContain('eskirgan');
  });

  it('sends a code only for the person’s own contact with the number typed on the site', async () => {
    // Someone else's contact.
    await handleBotUpdate(chat({ contact: { phone_number: '998901234567', user_id: 5 } }), deps());
    expect(lastReply()[1]).toContain('o‘z raqamingizni');

    // Their own, but another number.
    state.admin.respond(
      'telegram_logins:select',
      ok({ id: LOGIN, phone_hash: phoneHash(key(), '998901234567'), locale: 'uz', codes_sent: 0 }),
    );
    await handleBotUpdate(chat({ contact: { phone_number: '998935554433', user_id: TG } }), deps());
    expect(lastReply()[1]).toContain('mos kelmadi');
    expect(state.admin.find('telegram_logins', 'update')).toHaveLength(0);

    // Their own, the same number: a code, kept only as a hash.
    state.admin.respond(
      'telegram_logins:select',
      ok({ id: LOGIN, phone_hash: phoneHash(key(), '998901234567'), locale: 'uz', codes_sent: 0 }),
    );
    await handleBotUpdate(
      chat({ contact: { phone_number: '+998901234567', user_id: TG } }),
      deps(),
    );
    const code = /<b>(\d{6})<\/b>/.exec(lastReply()[1])![1]!;
    const [saved] = state.admin.find('telegram_logins', 'update');
    expect(saved!.payload).toMatchObject({
      code_hash: codeHash(LOGIN, code),
      codes_sent: 1,
      display_name: 'Leyla',
    });
    expect(JSON.stringify(saved!.payload)).not.toContain(code);
    expect(lastReply()[2]).toEqual({ remove_keyboard: true });
  });

  it('stops after three codes, and explains itself to anyone else', async () => {
    state.admin.respond(
      'telegram_logins:select',
      ok({ id: LOGIN, phone_hash: phoneHash(key(), '998901234567'), locale: 'en', codes_sent: 3 }),
    );
    await handleBotUpdate(chat({ contact: { phone_number: '998901234567', user_id: TG } }), deps());
    expect(lastReply()[1]).toContain('Too many codes');

    await handleBotUpdate(chat({ text: 'salom' }), deps());
    expect(lastReply()[1]).toContain('maktora.example');
    sent.chat.mockClear();
    await handleBotUpdate(
      { message: { chat: { id: -5, type: 'group' }, from: { id: TG }, text: '/start' } },
      deps(),
    );
    expect(sent.chat).not.toHaveBeenCalled();
  });
});

describe('the webhook', () => {
  const post = (secret: string, body: object) =>
    webhook(
      new Request('https://maktora.example/api/telegram/webhook', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': secret },
        body: JSON.stringify(body),
      }) as never,
    );

  it('answers only calls that carry our secret', async () => {
    expect((await post('wrong', { message: {} })).status).toBe(401);
    expect(sent.chat).not.toHaveBeenCalled();
    const response = await post(webhookSecret(BOT_TOKEN), {
      message: { chat: { id: TG, type: 'private' }, from: { id: TG }, text: '/start' },
    });
    expect(response.status).toBe(200);
    // The welcome opens Maktora as the Mini App.
    expect(sent.chat).toHaveBeenCalledWith(BOT_TOKEN, TG, expect.stringContaining('Maktora'), {
      inline_keyboard: [
        [{ text: 'Maktora’ni ochish', web_app: { url: 'https://maktora.example/tg' } }],
      ],
    });
  });
});

describe('signing in, step 2: the code', () => {
  const login = (over: Record<string, unknown> = {}) => ({
    id: LOGIN,
    browser_hash: sha256Hex(SECRET),
    intent: 'signIn',
    user_id: null,
    next_path: '/dashboard',
    locale: 'uz',
    telegram_id: TG,
    display_name: 'Leyla',
    code_hash: codeHash(LOGIN, '123456'),
    code_expires_at: new Date(Date.now() + 60_000).toISOString(),
    attempts: 0,
    used_at: null,
    expires_at: new Date(Date.now() + 600_000).toISOString(),
    ...over,
  });
  const holding = () => {
    state.cookie = `${LOGIN}.${SECRET}`;
  };
  const counted = () =>
    state.admin.respond('telegram_logins:update', ok({ id: LOGIN }), ok({ id: LOGIN }));

  it('signs a new person in: an account without email, Telegram linked, the bot as channel', async () => {
    holding();
    state.admin.users.set(OWNER, { id: OWNER, email: PLACEHOLDER });
    state.admin.respond('telegram_logins:select', ok(login()));
    counted();
    await expect(actions.verifyTelegramCodeAction('123 456')).rejects.toThrow('NEXT_REDIRECT');
    expect(redirects.next).toHaveBeenCalledWith('/dashboard');
    expect(authAdmin().createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: PLACEHOLDER, email_confirm: true }),
    );
    expect(state.admin.find('telegram_accounts', 'insert')[0]!.payload).toEqual({
      user_id: OWNER,
      telegram_id: TG,
      display_name: 'Leyla',
    });
    expect(state.admin.find('profiles', 'update')[0]!.payload).toEqual({
      notify_channel: 'telegram',
    });
    expect(serverAuth().verifyOtp).toHaveBeenCalledWith({
      token_hash: 'hashed',
      type: 'magiclink',
    });
    // The try is counted first, then the request is spent, and the cookie goes.
    const updates = state.admin.find('telegram_logins', 'update').map((q) => q.payload);
    expect(updates[0]).toEqual({ attempts: 1 });
    expect(updates[1]).toHaveProperty('used_at');
    expect(jar.set).toHaveBeenCalledWith('mk_tgl', '', expect.objectContaining({ maxAge: 0 }));
    expect(sent.email).not.toHaveBeenCalled();
  });

  it('sends an account with two-step sign-in on to its code', async () => {
    holding();
    state.aal = { currentLevel: 'aal1', nextLevel: 'aal2' };
    state.admin.users.set(OTHER, { id: OTHER, email: 'leyla@example.com' });
    state.admin.respond('telegram_logins:select', ok(login({ next_path: '/create' })));
    state.admin.respond('telegram_accounts:select', ok({ user_id: OTHER }));
    counted();
    await expect(actions.verifyTelegramCodeAction('123456')).rejects.toThrow('NEXT_REDIRECT');
    expect(redirects.next).toHaveBeenCalledWith('/login/verify?next=%2Fcreate');
    expect(authAdmin().createUser).not.toHaveBeenCalled();
  });

  it('works only in the browser that typed the number', async () => {
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({
      ok: false,
      code: 'expired',
    });
    state.cookie = `${LOGIN}.${'T'.repeat(43)}`;
    state.admin.respond('telegram_logins:select', ok(login()));
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({
      ok: false,
      code: 'expired',
    });
    expect(state.admin.find('telegram_logins', 'update')).toHaveLength(0);
  });

  it('says to confirm in the bot first, and refuses a spent or late request', async () => {
    holding();
    state.admin.respond(
      'telegram_logins:select',
      ok(login({ code_hash: null, code_expires_at: null })),
    );
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({
      ok: false,
      code: 'notConfirmed',
    });
    state.admin.respond('telegram_logins:select', ok(login({ used_at: new Date().toISOString() })));
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({
      ok: false,
      code: 'expired',
    });
    state.admin.respond(
      'telegram_logins:select',
      ok(login({ code_expires_at: new Date(Date.now() - 1000).toISOString() })),
    );
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({
      ok: false,
      code: 'expired',
    });
  });

  it('counts wrong codes and stops after five', async () => {
    holding();
    state.admin.respond('telegram_logins:select', ok(login({ attempts: 3 })));
    state.admin.respond('telegram_logins:update', ok({ id: LOGIN }));
    expect(await actions.verifyTelegramCodeAction('654321')).toEqual({
      ok: false,
      code: 'invalidCode',
    });
    state.admin.respond('telegram_logins:select', ok(login({ attempts: 4 })));
    state.admin.respond('telegram_logins:update', ok({ id: LOGIN }));
    expect(await actions.verifyTelegramCodeAction('654321')).toEqual({
      ok: false,
      code: 'tooManyAttempts',
    });
    state.admin.respond('telegram_logins:select', ok(login({ attempts: 5 })));
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({
      ok: false,
      code: 'tooManyAttempts',
    });
    expect(serverAuth().verifyOtp).not.toHaveBeenCalled();
    expect(await actions.verifyTelegramCodeAction('12')).toEqual({
      ok: false,
      code: 'invalidCode',
    });
  });

  it('links Telegram to the signed-in account that asked, and only to it', async () => {
    holding();
    state.user = { id: OWNER, email: 'amir@example.com' };
    state.admin.respond('telegram_logins:select', ok(login({ intent: 'link', user_id: OWNER })));
    counted();
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({ ok: true });
    expect(state.admin.find('telegram_accounts', 'upsert')[0]!.payload).toMatchObject({
      user_id: OWNER,
      telegram_id: TG,
    });

    state.user = { id: OTHER, email: 'leyla@example.com' };
    state.admin.respond('telegram_logins:select', ok(login({ intent: 'link', user_id: OWNER })));
    counted();
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({
      ok: false,
      code: 'sessionExpired',
    });
    expect(state.admin.find('telegram_accounts', 'upsert')).toHaveLength(1);
  });

  it('will not link a Telegram that belongs to another account', async () => {
    holding();
    state.user = { id: OWNER, email: 'amir@example.com' };
    state.admin.respond('telegram_logins:select', ok(login({ intent: 'link', user_id: OWNER })));
    state.admin.respond('telegram_accounts:select', ok({ user_id: OTHER }));
    counted();
    expect(await actions.verifyTelegramCodeAction('123456')).toEqual({ ok: false, code: 'taken' });
    expect(state.admin.find('telegram_accounts', 'upsert')).toHaveLength(0);
  });

  it('undoes its own new account when another tab linked the same person first', async () => {
    holding();
    state.admin.users.set(OTHER, { id: OTHER, email: PLACEHOLDER });
    state.admin.respond('telegram_logins:select', ok(login()));
    state.admin.respond('telegram_accounts:select', ok(null), ok({ user_id: OTHER }));
    state.admin.respond('telegram_accounts:insert', err('23505'));
    counted();
    await expect(actions.verifyTelegramCodeAction('123456')).rejects.toThrow('NEXT_REDIRECT');
    expect(authAdmin().deleteUser).toHaveBeenCalledWith(OWNER);
  });
});

describe('the Mini App', () => {
  const launch = (over: Record<string, string> = {}) => {
    const fields = Object.entries({
      auth_date: String(Math.floor(Date.now() / 1000) - 30),
      user: JSON.stringify({ id: TG, first_name: 'Leyla' }),
      ...over,
    });
    const params = new URLSearchParams(fields);
    params.set('hash', initDataHash(fields, BOT_TOKEN));
    return params.toString();
  };

  it('signs in the account for the Telegram id that opened it, made on first use', async () => {
    state.admin.users.set(OWNER, { id: OWNER, email: PLACEHOLDER });
    expect(await actions.signInWithMiniAppAction(launch(), '/letters/abc')).toEqual({
      ok: true,
      next: '/letters/abc',
    });
    expect(authAdmin().createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: PLACEHOLDER, email_confirm: true }),
    );
    expect(serverAuth().verifyOtp).toHaveBeenCalledWith({
      token_hash: 'hashed',
      type: 'magiclink',
    });
  });

  it('keeps a session that is already this person’s, and sends two-step accounts to their code', async () => {
    state.user = { id: OTHER, email: 'leyla@example.com' };
    state.admin.respond('telegram_accounts:select', ok({ user_id: OTHER }));
    expect(await actions.signInWithMiniAppAction(launch())).toEqual({
      ok: true,
      next: '/dashboard',
    });
    expect(serverAuth().verifyOtp).not.toHaveBeenCalled();

    state.user = null;
    state.aal = { currentLevel: 'aal1', nextLevel: 'aal2' };
    state.admin.users.set(OTHER, { id: OTHER, email: 'leyla@example.com' });
    state.admin.respond('telegram_accounts:select', ok({ user_id: OTHER }));
    expect(await actions.signInWithMiniAppAction(launch(), '/create')).toEqual({
      ok: true,
      next: '/login/verify?next=%2Fcreate',
    });
  });

  it('refuses data not signed for our bot, and goes only to pages of this site', async () => {
    const forged = new URLSearchParams(launch());
    forged.set('user', JSON.stringify({ id: 1, first_name: 'Mallory' }));
    expect(await actions.signInWithMiniAppAction(forged.toString())).toEqual({
      ok: false,
      code: 'expired',
    });
    expect(authAdmin().createUser).not.toHaveBeenCalled();
    state.admin.users.set(OWNER, { id: OWNER, email: PLACEHOLDER });
    expect(await actions.signInWithMiniAppAction(launch(), 'https://evil.example')).toEqual({
      ok: true,
      next: '/dashboard',
    });
  });
});

describe('settings actions', () => {
  it('will not unlink the only way into an account', async () => {
    state.user = { id: OWNER, email: PLACEHOLDER };
    state.admin.users.set(OWNER, { id: OWNER, email: PLACEHOLDER });
    expect(await actions.unlinkTelegramAction()).toEqual({ ok: false, code: 'needsEmail' });
    expect(state.admin.find('telegram_accounts', 'delete')).toHaveLength(0);

    state.admin.users.set(OWNER, { id: OWNER, email: 'amir@example.com' });
    expect(await actions.unlinkTelegramAction()).toEqual({ ok: true });
    expect(state.admin.find('telegram_accounts', 'delete')[0]!.filters).toEqual([
      ['eq', 'user_id', OWNER],
    ]);
    expect(state.admin.find('profiles', 'update')[0]!.payload).toEqual({ notify_channel: 'email' });
  });

  it('checks the bot: a refusal is remembered, a delivery clears it', async () => {
    state.user = { id: OWNER, email: 'amir@example.com' };
    state.admin.respond('telegram_accounts:select', ok({ telegram_id: Number(TG) }));
    sent.bot.mockResolvedValueOnce({ status: 'blocked', provider: 'telegram' });
    expect(await actions.testTelegramAction()).toEqual({ ok: false, code: 'blocked' });
    expect(state.admin.find('telegram_accounts', 'update')[0]!.payload).toEqual({
      messages_allowed: false,
    });

    state.admin.respond('telegram_accounts:select', ok({ telegram_id: Number(TG) }));
    expect(await actions.testTelegramAction()).toEqual({ ok: true });
    expect(state.admin.find('telegram_accounts', 'update')[1]!.payload).toEqual({
      messages_allowed: true,
    });
  });
});
