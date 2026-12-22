// @vitest-environment node
/**
 * Telegram against recording stand-ins for Supabase, Telegram and the bot:
 *
 *  - notifications go to the channel the sender chose, fall back once when
 *    the bot is refused (and remember it), and never to a placeholder;
 *  - the callback accepts only our own state, signs in the account for that
 *    Telegram id (making one, without any email), sends two-step accounts on
 *    to their code, and links Telegram only to the account that asked;
 *  - the settings actions keep an account reachable and check the bot.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';

const OWNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TG = '987654321';
const PLACEHOLDER = `tg-${TG}@telegram.maktora.invalid`;

const state = {
  admin: null as unknown as FakeSupabase,
  server: null as unknown as FakeSupabase,
  user: null as { id: string; email: string | null } | null,
  identity: { telegramId: TG, name: 'Leyla' } as { telegramId: string; name: string | null } | null,
  idToken: 'id.token.sig' as string | null,
  cookie: undefined as string | undefined,
  rateLimited: false,
  aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
};
const sent = vi.hoisted(() => ({
  email: vi.fn(),
  bot: vi.fn(),
  log: vi.fn(async () => undefined),
}));
const jar = vi.hoisted(() => ({ set: vi.fn(), get: vi.fn() }));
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
}));
vi.mock('@/lib/telegram/oidc', async (original) => ({
  ...(await original<typeof import('@/lib/telegram/oidc')>()),
  exchangeCode: vi.fn(async () => state.idToken),
  verifyIdToken: vi.fn(async () => state.identity),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      jar.get(name);
      return state.cookie === undefined ? undefined : { name, value: state.cookie };
    },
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
const { GET: callback } = await import('@/app/api/auth/telegram/callback/route');
const actions = await import('@/features/auth/server/telegram-actions');
const { encodeFlow } = await import('@/features/auth/server/telegram');

const opened = {
  kind: 'opened' as const,
  locale: 'uz' as const,
  senderName: 'Amir',
  recipientName: 'Leyla',
  dashboardUrl: 'https://maktora.example/dashboard',
};

const serverAuth = () =>
  state.server.client.auth as unknown as Record<string, ReturnType<typeof vi.fn>>;
const authAdmin = () =>
  state.admin.client.auth.admin as unknown as Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
  vi.stubEnv('TELEGRAM_CLIENT_ID', '7123456789');
  vi.stubEnv('TELEGRAM_CLIENT_SECRET', 'secret');
  state.admin = fakeSupabase();
  state.server = fakeSupabase();
  state.user = null;
  state.identity = { telegramId: TG, name: 'Leyla' };
  state.idToken = 'id.token.sig';
  state.cookie = undefined;
  state.rateLimited = false;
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
      expect.objectContaining({ chatId: TG, kind: 'letter.opened' }),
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

function request(query: Record<string, string | undefined>) {
  const url = new URL('https://maktora.example/api/auth/telegram/callback');
  for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, v);
  return { url: url.toString(), nextUrl: url } as never;
}

const flow = (over: Partial<Parameters<typeof encodeFlow>[0]> = {}) =>
  encodeFlow({
    state: 'our-state',
    verifier: 'v',
    intent: 'signIn',
    userId: null,
    next: '/dashboard',
    locale: 'uz',
    ...over,
  });

const location = (response: Response) =>
  new URL(response.headers.get('location')!).pathname +
  new URL(response.headers.get('location')!).search;

describe('coming back from Telegram', () => {
  it('signs in a new person: an account without email, Telegram linked, the bot as channel', async () => {
    state.cookie = flow();
    state.admin.users.set(OWNER, { id: OWNER, email: PLACEHOLDER });
    const response = await callback(request({ code: 'c', state: 'our-state' }));
    expect(location(response)).toBe('/dashboard');
    expect(authAdmin().createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        email: PLACEHOLDER,
        email_confirm: true,
        user_metadata: expect.objectContaining({
          display_name: 'Leyla',
          signup_method: 'telegram',
        }),
      }),
    );
    expect(state.admin.find('telegram_accounts', 'insert')[0]!.payload).toEqual({
      user_id: OWNER,
      telegram_id: Number(TG),
      display_name: 'Leyla',
    });
    expect(state.admin.find('profiles', 'update')[0]!.payload).toEqual({
      notify_channel: 'telegram',
    });
    expect(serverAuth().verifyOtp).toHaveBeenCalledWith({
      token_hash: 'hashed',
      type: 'magiclink',
    });
    expect(sent.email).not.toHaveBeenCalled();
    // The one-time round-trip cookie is gone.
    expect(jar.set).toHaveBeenCalledWith('mk_tg', '', expect.objectContaining({ maxAge: 0 }));
  });

  it('signs a known person into their existing account', async () => {
    state.cookie = flow();
    state.admin.users.set(OTHER, { id: OTHER, email: 'leyla@example.com' });
    state.admin.respond('telegram_accounts:select', ok({ user_id: OTHER }));
    const response = await callback(request({ code: 'c', state: 'our-state' }));
    expect(location(response)).toBe('/dashboard');
    expect(authAdmin().createUser).not.toHaveBeenCalled();
    expect(authAdmin().generateLink).toHaveBeenCalledWith({
      type: 'magiclink',
      email: 'leyla@example.com',
    });
  });

  it('sends an account with two-step sign-in on to its code', async () => {
    state.cookie = flow({ next: '/create' });
    state.aal = { currentLevel: 'aal1', nextLevel: 'aal2' };
    state.admin.users.set(OTHER, { id: OTHER, email: 'leyla@example.com' });
    state.admin.respond('telegram_accounts:select', ok({ user_id: OTHER }));
    const response = await callback(request({ code: 'c', state: 'our-state' }));
    expect(location(response)).toBe('/login/verify?next=%2Fcreate');
  });

  it('refuses a state that is not ours, a missing cookie, a cancelled login', async () => {
    state.cookie = flow();
    for (const query of [
      { code: 'c', state: 'their-state' },
      { error: 'access_denied', state: 'our-state' },
      { state: 'our-state' },
    ]) {
      const response = await callback(request(query));
      expect(location(response)).toBe('/login?error=oauth');
    }
    state.cookie = undefined;
    expect(location(await callback(request({ code: 'c', state: 'our-state' })))).toBe(
      '/login?error=oauth',
    );
    expect(serverAuth().verifyOtp).not.toHaveBeenCalled();
  });

  it('refuses when the ID token does not check out', async () => {
    state.cookie = flow();
    state.identity = null;
    const response = await callback(request({ code: 'c', state: 'our-state' }));
    expect(location(response)).toBe('/login?error=oauth');
    expect(authAdmin().createUser).not.toHaveBeenCalled();
  });

  it('links Telegram to the signed-in account that asked, and only to it', async () => {
    state.user = { id: OWNER, email: 'amir@example.com' };
    state.cookie = flow({ intent: 'link', userId: OWNER, locale: 'en' });
    const linked = await callback(request({ code: 'c', state: 'our-state' }));
    expect(location(linked)).toBe('/en/settings/account?telegram=linked');
    expect(state.admin.find('telegram_accounts', 'upsert')[0]!.payload).toMatchObject({
      user_id: OWNER,
      telegram_id: Number(TG),
    });

    // Someone else is signed in now: nothing is linked.
    state.cookie = flow({ intent: 'link', userId: OTHER, locale: 'en' });
    const other = await callback(request({ code: 'c', state: 'our-state' }));
    expect(location(other)).toBe('/en/settings/account?telegram=failed');
    expect(state.admin.find('telegram_accounts', 'upsert')).toHaveLength(1);
  });

  it('will not link a Telegram that belongs to another account', async () => {
    state.user = { id: OWNER, email: 'amir@example.com' };
    state.cookie = flow({ intent: 'link', userId: OWNER });
    state.admin.respond('telegram_accounts:select', ok({ user_id: OTHER }));
    const response = await callback(request({ code: 'c', state: 'our-state' }));
    expect(location(response)).toBe('/settings/account?telegram=taken');
    expect(state.admin.find('telegram_accounts', 'upsert')).toHaveLength(0);
  });

  it('undoes its own new account when another tab linked the same person first', async () => {
    state.cookie = flow();
    state.admin.users.set(OTHER, { id: OTHER, email: PLACEHOLDER });
    state.admin.respond('telegram_accounts:select', ok(null), ok({ user_id: OTHER }));
    state.admin.respond('telegram_accounts:insert', err('23505'));
    const response = await callback(request({ code: 'c', state: 'our-state' }));
    expect(location(response)).toBe('/dashboard');
    expect(authAdmin().deleteUser).toHaveBeenCalledWith(OWNER);
  });
});

describe('settings actions', () => {
  it('leaves for Telegram with a fresh state kept in an httpOnly cookie', async () => {
    await expect(actions.startTelegramAction('signIn', '/create')).rejects.toThrow('NEXT_REDIRECT');
    const [name, value, options] = jar.set.mock.calls[0]!;
    expect(name).toBe('mk_tg');
    expect(options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api/auth/telegram',
    });
    const target = new URL(redirects.next.mock.calls[0]![0] as string);
    expect(target.origin).toBe('https://oauth.telegram.org');
    const saved = JSON.parse(Buffer.from(value as string, 'base64url').toString());
    expect(target.searchParams.get('state')).toBe(saved.state);
    expect(saved).toMatchObject({ intent: 'signIn', next: '/create', userId: null });
  });

  it('is unavailable without the Telegram client, and linking needs a session', async () => {
    vi.stubEnv('TELEGRAM_CLIENT_SECRET', '');
    expect(await actions.startTelegramAction('signIn')).toEqual({ ok: false, code: 'unavailable' });
    vi.stubEnv('TELEGRAM_CLIENT_SECRET', 'secret');
    expect(await actions.startTelegramAction('link')).toEqual({
      ok: false,
      code: 'sessionExpired',
    });
  });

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
