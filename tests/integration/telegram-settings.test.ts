// @vitest-environment node
/**
 * The settings side of Telegram accounts: the notification channel must be
 * one that can reach the person, "add an email" on an account without one
 * goes through our own signed link, and that link sets the address only on
 * an account that still has no real one.
 */
import { AuthApiError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';
import { emailAddKey, signEmailAdd } from '@/features/profiles/email-add-token';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PLACEHOLDER = 'tg-42@telegram.maktora.invalid';
const KEY = Buffer.alloc(32, 7).toString('base64');

const state = {
  user: { id: ID, email: PLACEHOLDER } as { id: string; email: string } | null,
  db: null as unknown as FakeSupabase,
  admin: null as unknown as FakeSupabase,
};
const mail = vi.hoisted(() => ({ send: vi.fn() }));
const updateUserById = vi.fn();

vi.mock('@/lib/auth/session', () => ({
  getCurrentUser: async () => state.user,
  getAuthState: async () => (state.user ? { user: state.user, needsSecondStep: false } : null),
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => state.db.client,
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.admin.client }));
vi.mock('@/features/security/server/rate-limit', () => ({
  RATE_LIMITS: new Proxy({}, { get: (_t, name) => ({ name }) }),
  checkRateLimit: async () => true,
}));
vi.mock('@/features/notifications/server/send-email', () => ({ sendEmail: mail.send }));
vi.mock('@/features/letters/server/queries', () => ({ MEDIA_BUCKET: 'letter-media' }));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'en' }));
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
  redirect: () => {
    throw new Error('NEXT_REDIRECT');
  },
}));

const settings = await import('@/features/profiles/server/actions');
const { GET: emailAdd } = await import('@/app/api/auth/email-add/route');

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service');
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', KEY);
  state.user = { id: ID, email: PLACEHOLDER };
  state.db = fakeSupabase();
  state.admin = fakeSupabase();
  state.admin.users.set(ID, { id: ID, email: PLACEHOLDER });
  vi.clearAllMocks();
  updateUserById.mockResolvedValue({ data: {}, error: null });
  Object.assign(state.admin.client.auth.admin, { updateUserById });
  mail.send.mockResolvedValue({ status: 'sent', provider: 'resend', providerMessageId: 'x' });
});
afterEach(() => vi.unstubAllEnvs());

describe('notification channel', () => {
  it('chooses Telegram only with Telegram linked', async () => {
    expect(await settings.updateSettingsAction({ notifyChannel: 'telegram' })).toEqual({
      ok: false,
      code: 'invalid',
    });
    state.admin.respond('telegram_accounts:select', ok({ user_id: ID }));
    state.db.respond('profiles:update', ok({ id: ID }));
    expect(await settings.updateSettingsAction({ notifyChannel: 'telegram' })).toEqual({
      ok: true,
    });
    expect(state.db.find('profiles', 'update')[0]!.payload).toEqual({
      notify_channel: 'telegram',
    });
  });

  it('chooses email only with a real address', async () => {
    expect(await settings.updateSettingsAction({ notifyChannel: 'email' })).toEqual({
      ok: false,
      code: 'invalid',
    });
    state.admin.users.set(ID, { id: ID, email: 'leyla@example.com' });
    state.db.respond('profiles:update', ok({ id: ID }));
    expect(await settings.updateSettingsAction({ notifyChannel: 'email' })).toEqual({ ok: true });
  });
});

describe('adding an email to a Telegram account', () => {
  it('sends one signed link to the new address and changes nothing yet', async () => {
    state.db.respond('profiles:select', ok({ display_name: 'Leyla' }));
    expect(await settings.changeEmailAction('leyla@example.com')).toEqual({ ok: true });
    const [message] = mail.send.mock.calls[0]!;
    expect(message).toMatchObject({ to: 'leyla@example.com', kind: 'auth.emailAdd' });
    expect(message.text).toContain('https://maktora.example/api/auth/email-add?token=');
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('refuses a placeholder as the new address', async () => {
    expect(await settings.changeEmailAction('tg-1@telegram.maktora.invalid')).toEqual({
      ok: false,
      code: 'invalid',
    });
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('is unavailable when the email could not go out in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    mail.send.mockResolvedValue({ status: 'not_sent', provider: 'dev', reason: 'not_configured' });
    expect(await settings.changeEmailAction('leyla@example.com')).toEqual({
      ok: false,
      code: 'unavailable',
    });
  });
});

describe('the email-add link', () => {
  const key = emailAddKey(KEY)!;
  const link = (token: string) => {
    const url = new URL(`https://maktora.example/api/auth/email-add?token=${token}`);
    return { url: url.toString(), nextUrl: url } as never;
  };
  const where = (response: Response) => {
    const url = new URL(response.headers.get('location')!);
    return url.pathname + url.search;
  };
  const token = () => signEmailAdd(key, { userId: ID, email: 'leyla@example.com', locale: 'en' });

  it('sets the address, confirmed, on an account that still has none', async () => {
    expect(where(await emailAdd(link(token())))).toBe('/en/settings/account?email=added');
    expect(updateUserById).toHaveBeenCalledWith(ID, {
      email: 'leyla@example.com',
      email_confirm: true,
    });
  });

  it('will not replace an address added since, nor accept a forged link', async () => {
    const valid = token();
    state.admin.users.set(ID, { id: ID, email: 'other@example.com' });
    expect(where(await emailAdd(link(valid)))).toBe('/en/settings/account?email=expired');
    expect(where(await emailAdd(link(`${valid}x`)))).toBe('/settings/account?email=expired');
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('says so when the address belongs to another account', async () => {
    updateUserById.mockResolvedValue({
      data: {},
      error: new AuthApiError('taken', 422, 'email_exists'),
    });
    expect(where(await emailAdd(link(token())))).toBe('/en/settings/account?email=taken');
  });
});
