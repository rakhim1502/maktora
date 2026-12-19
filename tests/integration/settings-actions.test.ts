// @vitest-environment node
/**
 * Settings (D7, D8) and two-step sign-in actions against recording stand-ins
 * for Supabase: what each validates, which session it acts as, and that the
 * irreversible ones (account deletion, turning two-step off) ask for proof.
 */
import { AuthApiError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';

const USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'amir@example.com' };
const FACTOR = '55555555-5555-4555-8555-555555555555';

const state = {
  user: USER as typeof USER | null,
  needsSecondStep: false,
  rateLimited: false,
  db: null as unknown as FakeSupabase,
  admin: null as unknown as FakeSupabase,
};
const auth = {
  updateUser: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  mfa: {
    listFactors: vi.fn(),
    enroll: vi.fn(),
    unenroll: vi.fn(async () => ({ data: {}, error: null })),
    challengeAndVerify: vi.fn(),
  },
};
const deleteUser = vi.fn(async () => ({ data: {}, error: null }));
const redirects = vi.hoisted(() => ({ intl: vi.fn(), next: vi.fn() }));

vi.mock('@/lib/auth/session', () => ({
  getCurrentUser: async () => (state.needsSecondStep ? null : state.user),
  getAuthState: async () =>
    state.user ? { user: state.user, needsSecondStep: state.needsSecondStep } : null,
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => state.db.client,
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.admin.client }));
vi.mock('@/features/security/server/rate-limit', () => ({
  RATE_LIMITS: new Proxy({}, { get: (_t, name) => ({ name }) }),
  checkRateLimit: async () => !state.rateLimited,
}));
vi.mock('@/features/letters/server/queries', () => ({ MEDIA_BUCKET: 'letter-media' }));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'en' }));
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) =>
    locale === 'en' ? `/en${href}` : href,
  redirect: (to: unknown) => {
    redirects.intl(to);
    throw new Error('NEXT_REDIRECT');
  },
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    redirects.next(to);
    throw new Error('NEXT_REDIRECT');
  },
}));

const settings = await import('@/features/profiles/server/actions');
const twoStep = await import('@/features/auth/server/two-step');

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
  state.user = USER;
  state.needsSecondStep = false;
  state.rateLimited = false;
  state.db = fakeSupabase();
  state.admin = fakeSupabase();
  Object.assign(state.db.client.auth, auth);
  Object.assign(state.admin.client.auth.admin, { deleteUser });
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllEnvs());

describe('settings', () => {
  it('saves only known settings, as the user, on their own profile', async () => {
    expect(await settings.updateSettingsAction({})).toEqual({ ok: false, code: 'invalid' });
    expect(await settings.updateSettingsAction({ analyticsLevel: 'everything' } as never)).toEqual({
      ok: false,
      code: 'invalid',
    });
    expect(await settings.updateSettingsAction({ plan: 'atelier' } as never)).toEqual({
      ok: false,
      code: 'invalid',
    });

    state.db.respond('profiles:update', ok({ id: USER.id }));
    expect(
      await settings.updateSettingsAction({
        notifyBeforeReveal: true,
        retentionPolicy: 'one_year',
      }),
    ).toEqual({ ok: true });
    const [update] = state.db.find('profiles', 'update');
    expect(update!.payload).toEqual({ notify_before_reveal: true, retention_policy: 'one_year' });
    expect(update!.filters).toContainEqual(['eq', 'id', USER.id]);
    expect(state.admin.queries).toHaveLength(0);
  });

  it('refuses a signed-out visitor, and a session still owing its second step', async () => {
    state.user = null;
    expect(await settings.updateSettingsAction({ notifyOnOpen: false })).toEqual({
      ok: false,
      code: 'sessionExpired',
    });
    state.user = USER;
    state.needsSecondStep = true;
    expect(await settings.updateSettingsAction({ notifyOnOpen: false })).toEqual({
      ok: false,
      code: 'sessionExpired',
    });
  });

  it('changes the email only through a confirmation link that comes back to settings', async () => {
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    expect(await settings.changeEmailAction('not an email')).toEqual({
      ok: false,
      code: 'invalid',
    });
    expect(await settings.changeEmailAction('AMIR@example.com')).toEqual({ ok: true });
    expect(auth.updateUser).not.toHaveBeenCalled();

    expect(await settings.changeEmailAction('new@example.com')).toEqual({ ok: true });
    const [attrs, options] = auth.updateUser.mock.calls[0]!;
    expect(attrs).toEqual({ email: 'new@example.com' });
    const url = new URL(options.emailRedirectTo);
    expect(url.origin).toBe('https://maktora.example');
    expect(url.searchParams.get('next')).toBe('/en/settings/account');

    auth.updateUser.mockResolvedValue({
      data: {},
      error: new AuthApiError('taken', 422, 'email_exists'),
    });
    expect(await settings.changeEmailAction('taken@example.com')).toEqual({
      ok: false,
      code: 'emailTaken',
    });
  });
});

describe('account deletion', () => {
  it('does nothing without the exact words', async () => {
    expect(await settings.deleteAccountAction('delete')).toEqual({ ok: false, code: 'invalid' });
    expect(state.db.queries).toHaveLength(0);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('removes the user’s files and letters, then the account, then signs out', async () => {
    state.db.respond(
      'letter_media:select',
      ok([{ storage_path: `${USER.id}/l1/a.jpg` }, { storage_path: 'someone-else/l2/b.jpg' }]),
    );
    await expect(settings.deleteAccountAction('xatlarimni o‘chir')).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(state.admin.bucket.remove).toHaveBeenCalledWith([`${USER.id}/l1/a.jpg`]);
    const [letters] = state.db.find('letters', 'delete');
    expect(letters!.filters).toContainEqual(['eq', 'owner_id', USER.id]);
    expect(deleteUser).toHaveBeenCalledWith(USER.id);
    expect(auth.signOut).toHaveBeenCalled();
    expect(redirects.intl).toHaveBeenCalledWith({ href: '/', locale: 'en' });
  });

  it('keeps the account if its letters could not be deleted', async () => {
    state.db.respond('letter_media:select', ok([]));
    state.db.respond('letters:delete', { data: null, error: { code: '42501' } });
    expect(await settings.deleteAccountAction('delete my letters')).toEqual({
      ok: false,
      code: 'generic',
    });
    expect(deleteUser).not.toHaveBeenCalled();
  });
});

describe('two-step sign-in', () => {
  const verified = { id: FACTOR, status: 'verified', factor_type: 'totp' };

  it('turns on with a fresh secret, clearing unfinished attempts first', async () => {
    auth.mfa.listFactors.mockResolvedValue({
      data: { all: [{ id: 'stale', status: 'unverified' }], totp: [] },
      error: null,
    });
    auth.mfa.enroll.mockResolvedValue({
      data: { id: FACTOR, totp: { uri: 'otpauth://totp/x', secret: 'ABC', qr_code: '' } },
      error: null,
    });
    expect(await twoStep.startTwoStepAction()).toEqual({
      ok: true,
      factorId: FACTOR,
      uri: 'otpauth://totp/x',
      secret: 'ABC',
    });
    expect(auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'stale' });
    expect(auth.mfa.enroll).toHaveBeenCalledWith(
      expect.objectContaining({ factorType: 'totp', issuer: 'Maktora' }),
    );
  });

  it('accepts only six digits, and maps a wrong code to "invalid code"', async () => {
    expect(await twoStep.confirmTwoStepAction(FACTOR, '12345')).toEqual({
      ok: false,
      code: 'invalidCode',
    });
    expect(await twoStep.confirmTwoStepAction('nope', '123456')).toEqual({
      ok: false,
      code: 'invalidCode',
    });
    auth.mfa.challengeAndVerify.mockResolvedValue({
      data: null,
      error: new AuthApiError('Invalid TOTP code entered', 422, 'mfa_verification_failed'),
    });
    expect(await twoStep.confirmTwoStepAction(FACTOR, '123 456')).toEqual({
      ok: false,
      code: 'invalidCode',
    });
    expect(auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: FACTOR, code: '123456' });
  });

  it('turns off only with a current code', async () => {
    auth.mfa.listFactors.mockResolvedValue({
      data: { all: [verified], totp: [verified] },
      error: null,
    });
    auth.mfa.challengeAndVerify.mockResolvedValue({
      data: null,
      error: new AuthApiError('Invalid TOTP code entered', 422, 'mfa_verification_failed'),
    });
    expect(await twoStep.disableTwoStepAction('000000')).toEqual({
      ok: false,
      code: 'invalidCode',
    });
    expect(auth.mfa.unenroll).not.toHaveBeenCalled();

    auth.mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
    expect(await twoStep.disableTwoStepAction('123456')).toEqual({ ok: true });
    expect(auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: FACTOR });
  });

  it('finishes sign-in with the code and goes on only to a safe local path', async () => {
    state.needsSecondStep = true;
    auth.mfa.listFactors.mockResolvedValue({
      data: { all: [verified], totp: [verified] },
      error: null,
    });
    auth.mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });

    await expect(twoStep.verifySecondStepAction('123456', '/en/letters')).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(redirects.next).toHaveBeenLastCalledWith('/en/letters');
    await expect(twoStep.verifySecondStepAction('123456', 'https://evil.example/')).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(redirects.next).toHaveBeenLastCalledWith('/en/dashboard');

    state.rateLimited = true;
    expect(await twoStep.verifySecondStepAction('123456', null)).toEqual({
      ok: false,
      code: 'rateLimited',
    });
    state.user = null;
    state.rateLimited = false;
    expect(await twoStep.verifySecondStepAction('123456', null)).toEqual({
      ok: false,
      code: 'sessionExpired',
    });
  });
});
