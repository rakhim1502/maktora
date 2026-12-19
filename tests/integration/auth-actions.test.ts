// @vitest-environment node
/**
 * The account server actions against a stand-in Supabase Auth client: what
 * they send to Supabase, and what they tell the user for every outcome.
 * (The real Supabase project is exercised by the E2E suite once configured.)
 */
import { AuthApiError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = {
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  signInWithOtp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  getClaims: vi.fn(),
  signInWithOAuth: vi.fn(),
  signOut: vi.fn(),
};
const rateLimit = { allowed: true };

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth }) }));
vi.mock('@/features/security/server/rate-limit', () => ({
  RATE_LIMITS: { signInPerIp: {}, emailLinkPerAddress: {}, registerPerIp: {}, resetPerIp: {} },
  checkRateLimit: async () => rateLimit.allowed,
  clientIp: async () => '203.0.113.7',
}));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'uz' }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) =>
    locale === 'en' ? `/en${href}` : href,
  redirect: ({ href }: { href: string }) => {
    throw new Error(`REDIRECT ${href}`);
  },
}));

const {
  registerAction,
  requestPasswordResetAction,
  signInAction,
  signInWithOAuthAction,
  updatePasswordAction,
} = await import('@/features/auth/server/actions');

const APP = 'https://maktora.example';
const apiError = (status: number, code: string) => new AuthApiError('raw message', status, code);
const valid = { name: 'Amir Karimov', email: 'amir@example.com', password: 'yetarlicha-uzun' };

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_APP_URL', APP);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('AUTH_GOOGLE_ENABLED', 'true');
  vi.stubEnv('AUTH_APPLE_ENABLED', 'false');
  rateLimit.allowed = true;
  for (const fn of Object.values(auth)) fn.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe('registration', () => {
  it('creates the account with name, language and time zone, then asks to confirm', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null });
    const result = await registerAction(valid, { timezone: 'Asia/Samarkand' });

    expect(result).toEqual({ status: 'sent', kind: 'verify', email: 'amir@example.com' });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'amir@example.com',
      password: 'yetarlicha-uzun',
      options: {
        emailRedirectTo: `${APP}/api/auth/confirm?next=%2Fdashboard`,
        data: { display_name: 'Amir Karimov', locale: 'uz', timezone: 'Asia/Samarkand' },
      },
    });
  });

  it('drops a malformed time zone rather than trusting it', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null });
    await registerAction(valid, { timezone: "x'; drop table--" });
    expect(auth.signUp.mock.calls[0]![0].options.data.timezone).toBeUndefined();
  });

  it('goes straight to the desk when confirmation is off', async () => {
    auth.signUp.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { access_token: 't' } },
      error: null,
    });
    await expect(registerAction(valid, { next: '/en/create' })).rejects.toThrow(
      'REDIRECT /en/create',
    );
  });

  it('never redirects off-site', async () => {
    auth.signUp.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { access_token: 't' } },
      error: null,
    });
    await expect(registerAction(valid, { next: 'https://evil.example' })).rejects.toThrow(
      'REDIRECT /dashboard',
    );
  });

  it('validates on the server, whatever the browser sent', async () => {
    const result = await registerAction({ name: '', email: 'nope', password: 'short' });
    expect(result).toEqual({
      status: 'invalid',
      fieldErrors: { name: 'nameRequired', email: 'emailInvalid', password: 'passwordTooShort' },
    });
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it('explains weak passwords, rate limits and outages without echoing Supabase', async () => {
    auth.signUp.mockResolvedValueOnce({ data: {}, error: apiError(422, 'weak_password') });
    expect(await registerAction(valid)).toEqual({
      status: 'invalid',
      fieldErrors: { password: 'passwordWeak' },
    });

    auth.signUp.mockResolvedValueOnce({
      data: {},
      error: apiError(429, 'over_email_send_rate_limit'),
    });
    expect(await registerAction(valid)).toEqual({ status: 'error', code: 'rateLimited' });

    auth.signUp.mockResolvedValueOnce({ data: {}, error: apiError(500, 'unexpected_failure') });
    expect(await registerAction(valid)).toEqual({ status: 'error', code: 'emailUnavailable' });
  });

  it('stops before Supabase when our own rate limit is hit', async () => {
    rateLimit.allowed = false;
    expect(await registerAction(valid)).toEqual({ status: 'error', code: 'rateLimited' });
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it('says accounts are unavailable when Supabase is not configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    expect(await registerAction(valid)).toEqual({ status: 'error', code: 'unavailable' });
  });
});

describe('sign in', () => {
  it('with a password, goes to the safe next path', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    await expect(
      signInAction({ email: 'amir@example.com', password: 'p' }, '/letters'),
    ).rejects.toThrow('REDIRECT /letters');
    await expect(
      signInAction({ email: 'amir@example.com', password: 'p' }, '//evil.example'),
    ).rejects.toThrow('REDIRECT /dashboard');
  });

  it('with a wrong password, gives one message for both unknown email and wrong password', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: apiError(400, 'invalid_credentials'),
    });
    expect(await signInAction({ email: 'amir@example.com', password: 'wrong' })).toEqual({
      status: 'error',
      code: 'invalidCredentials',
    });
  });

  it('without a password, emails a link without revealing whether the account exists', async () => {
    auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });
    expect(await signInAction({ email: 'amir@example.com', password: '' })).toEqual({
      status: 'sent',
      kind: 'magicLink',
      email: 'amir@example.com',
    });
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'amir@example.com',
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${APP}/api/auth/confirm?next=%2Fdashboard`,
      },
    });

    // Unknown address: Supabase refuses, the user still sees "sent".
    auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: apiError(422, 'otp_disabled') });
    expect((await signInAction({ email: 'nobody@example.com', password: '' })).status).toBe('sent');

    // A real outage is reported.
    auth.signInWithOtp.mockResolvedValueOnce({
      data: {},
      error: apiError(500, 'unexpected_failure'),
    });
    expect(await signInAction({ email: 'amir@example.com', password: '' })).toEqual({
      status: 'error',
      code: 'emailUnavailable',
    });
  });
});

describe('password reset', () => {
  it('always answers "sent" and links back to the reset page', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    expect(await requestPasswordResetAction({ email: 'amir@example.com' })).toEqual({
      status: 'sent',
      kind: 'reset',
      email: 'amir@example.com',
    });
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('amir@example.com', {
      redirectTo: `${APP}/api/auth/confirm?next=%2Freset-password`,
    });
  });

  it('reports rate limits', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({
      data: {},
      error: apiError(429, 'over_email_send_rate_limit'),
    });
    expect(await requestPasswordResetAction({ email: 'amir@example.com' })).toEqual({
      status: 'error',
      code: 'rateLimited',
    });
  });

  it('sets the new password only inside the session the link opened', async () => {
    auth.getClaims.mockResolvedValueOnce({ data: null, error: null });
    expect(await updatePasswordAction({ password: 'yangi-uzun-parol' })).toEqual({
      status: 'error',
      code: 'sessionExpired',
    });
    expect(auth.updateUser).not.toHaveBeenCalled();

    auth.getClaims.mockResolvedValue({ data: { claims: { sub: 'u1' } }, error: null });
    auth.updateUser.mockResolvedValueOnce({ data: {}, error: apiError(422, 'same_password') });
    expect(await updatePasswordAction({ password: 'yangi-uzun-parol' })).toEqual({
      status: 'invalid',
      fieldErrors: { password: 'passwordSame' },
    });

    auth.updateUser.mockResolvedValueOnce({ data: {}, error: null });
    await expect(updatePasswordAction({ password: 'yangi-uzun-parol' })).rejects.toThrow(
      'REDIRECT /dashboard',
    );
  });
});

describe('social sign-in', () => {
  it('only starts for providers that are switched on', async () => {
    expect(await signInWithOAuthAction('apple')).toEqual({ status: 'error', code: 'unavailable' });
    expect(await signInWithOAuthAction('github')).toEqual({ status: 'error', code: 'unavailable' });
    expect(auth.signInWithOAuth).not.toHaveBeenCalled();

    auth.signInWithOAuth.mockResolvedValue({
      data: { url: 'https://accounts.google.com/o/oauth2' },
      error: null,
    });
    await expect(signInWithOAuthAction('google', '/en/create')).rejects.toThrow(
      'REDIRECT https://accounts.google.com/o/oauth2',
    );
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${APP}/api/auth/confirm?next=%2Fen%2Fcreate` },
    });
  });
});
