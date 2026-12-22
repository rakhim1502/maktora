// @vitest-environment node
/**
 * The admin panel's guard and actions, with the real access rule over a
 * recording stand-in for Supabase: who gets in, and that every change is
 * proved, bounded and logged before it happens.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashTokenForQuery } from '@/lib/security/tokens';
import { err, fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';

const ADMIN = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@example.com' };
const PERSON = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'leyla@example.com' };
const LETTER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'a'.repeat(43);
const CONFIRMED = '2026-12-01T00:00:00Z';

const state = {
  auth: null as null | {
    user: { id: string; email: string };
    needsSecondStep: boolean;
    passedSecondStep: boolean;
  },
  rateLimited: false,
  db: null as unknown as FakeSupabase,
};

vi.mock('@/lib/auth/session', () => ({ getAuthState: async () => state.auth }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.db.client }));
vi.mock('@/features/security/server/rate-limit', () => ({
  RATE_LIMITS: new Proxy({}, { get: (_t, name) => ({ name }) }),
  checkRateLimit: async () => !state.rateLimited,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) =>
    locale === 'uz' ? href : `/${locale}${href}`,
  redirect: ({ href }: { href: string | { pathname: string; query: { next: string } } }) => {
    throw new Error(
      typeof href === 'string' ? `TO ${href}` : `TO ${href.pathname}?next=${href.query.next}`,
    );
  },
}));

const access = await import('@/features/admin/server/access');
const actions = await import('@/features/admin/server/actions');

beforeEach(() => {
  vi.stubEnv('ADMIN_ACCOUNTS', ADMIN.email);
  state.auth = { user: ADMIN, needsSecondStep: false, passedSecondStep: true };
  state.rateLimited = false;
  state.db = fakeSupabase();
  state.db.users.set(ADMIN.id, { ...ADMIN, email_confirmed_at: CONFIRMED });
  state.db.users.set(PERSON.id, { ...PERSON, email_confirmed_at: CONFIRMED });
});
afterEach(() => vi.unstubAllEnvs());

const logged = () => state.db.find('admin_actions', 'insert').map((q) => q.payload);
const every = (): [string, () => Promise<unknown>][] => [
  ['setBlocked', () => actions.setBlockedAction(PERSON.id, true)],
  ['grantLetter', () => actions.grantLetterAction(PERSON.id)],
  ['setPlan', () => actions.setPlanAction(PERSON.id, { plan: 'atelier', months: 1 })],
  ['endPlan', () => actions.endPlanAction(PERSON.id)],
  ['closeLetter', () => actions.closeLetterAction(LETTER)],
  ['allowLetter', () => actions.allowLetterAction(LETTER)],
  ['findLetter', () => actions.findLetterAction(TOKEN)],
];

describe('who gets in', () => {
  const visit = () => access.requireAdmin('uz', '/admin/users');

  it('the named account, after two-step sign-in', async () => {
    await expect(visit()).resolves.toEqual(ADMIN);
    vi.stubEnv('ADMIN_ACCOUNTS', ADMIN.id.toUpperCase());
    await expect(visit()).resolves.toEqual(ADMIN);
  });

  it('others find no such page, and so does everyone when no admin is named', async () => {
    state.auth!.user = PERSON;
    await expect(visit()).rejects.toThrow('NOT_FOUND');
    state.auth!.user = ADMIN;
    vi.stubEnv('ADMIN_ACCOUNTS', '');
    await expect(visit()).rejects.toThrow('NOT_FOUND');
  });

  it('an address counts only confirmed, and as the account has it now', async () => {
    state.db.users.set(ADMIN.id, { ...ADMIN, email_confirmed_at: null });
    await expect(visit()).rejects.toThrow('NOT_FOUND');
    // The session still says owner@…, but the account's address has changed.
    state.db.users.set(ADMIN.id, {
      id: ADMIN.id,
      email: 'new@example.com',
      email_confirmed_at: CONFIRMED,
    });
    await expect(visit()).rejects.toThrow('NOT_FOUND');
  });

  it('sends the rest of the way: sign in, second step, or turning it on', async () => {
    state.auth!.passedSecondStep = false;
    await expect(visit()).rejects.toThrow('TO /admin/two-step');
    state.auth!.needsSecondStep = true;
    await expect(visit()).rejects.toThrow('TO /login/verify?next=/admin/users');
    state.auth = null;
    await expect(visit()).rejects.toThrow('TO /login?next=/admin/users');
  });
});

describe('every action', () => {
  it('refuses anyone but the admin with two-step sign-in, touching nothing', async () => {
    const refused = [
      null,
      { user: PERSON, needsSecondStep: false, passedSecondStep: true },
      { user: ADMIN, needsSecondStep: false, passedSecondStep: false },
      { user: ADMIN, needsSecondStep: true, passedSecondStep: false },
    ];
    for (const auth of refused) {
      state.auth = auth;
      for (const [name, run] of every())
        expect(await run(), name).toEqual({ ok: false, code: 'notAllowed' });
    }
    expect(state.db.queries).toHaveLength(0);
    expect(state.db.client.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it('is rate limited, and refuses malformed input', async () => {
    state.rateLimited = true;
    for (const [name, run] of every())
      expect(await run(), name).toEqual({ ok: false, code: 'rateLimited' });
    state.rateLimited = false;
    const invalid = { ok: false, code: 'invalid' };
    expect(await actions.setBlockedAction('x', true)).toEqual(invalid);
    expect(await actions.setBlockedAction(PERSON.id, 'yes')).toEqual(invalid);
    expect(await actions.setPlanAction(PERSON.id, { plan: 'free', months: 1 })).toEqual(invalid);
    expect(await actions.setPlanAction(PERSON.id, { plan: 'atelier', months: 2 })).toEqual(invalid);
    expect(await actions.closeLetterAction('x')).toEqual(invalid);
    expect(await actions.findLetterAction('https://maktora.example/')).toEqual(invalid);
    expect(state.db.queries).toHaveLength(0);
  });

  it('changes nothing when the log cannot be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const [name, run] of every().slice(0, 6)) {
      state.db.respond('admin_actions:insert', err('42501'));
      state.db.respond(
        'letters:select',
        ok({ id: LETTER, owner_id: PERSON.id, status: 'published' }),
      );
      expect(await run(), name).toEqual({ ok: false, code: 'generic' });
    }
    expect(
      state.db.queries.filter((q) => q.op !== 'select' && q.table !== 'admin_actions'),
    ).toEqual([]);
    expect(state.db.client.auth.admin.updateUserById).not.toHaveBeenCalled();
  });
});

describe('accounts', () => {
  it('blocks and unblocks signing in, and logs both', async () => {
    const update = state.db.client.auth.admin.updateUserById;
    expect(await actions.setBlockedAction(PERSON.id, true)).toEqual({ ok: true });
    expect(update).toHaveBeenLastCalledWith(PERSON.id, { ban_duration: '876000h' });
    expect(await actions.setBlockedAction(PERSON.id, false)).toEqual({ ok: true });
    expect(update).toHaveBeenLastCalledWith(PERSON.id, { ban_duration: 'none' });
    expect(logged()).toEqual([
      { admin_id: ADMIN.id, action: 'block_account', target_user: PERSON.id },
      { admin_id: ADMIN.id, action: 'unblock_account', target_user: PERSON.id },
    ]);
  });

  it('never blocks the admin or another admin', async () => {
    const refused = { ok: false, code: 'protected' };
    expect(await actions.setBlockedAction(ADMIN.id, true)).toEqual(refused);
    vi.stubEnv('ADMIN_ACCOUNTS', `${ADMIN.email},${PERSON.email}`);
    expect(await actions.setBlockedAction(PERSON.id, true)).toEqual(refused);
    expect(logged()).toEqual([]);
  });

  it('gives a letter and a plan, and ends only a plan given here', async () => {
    expect(await actions.grantLetterAction(PERSON.id)).toEqual({ ok: true });
    expect(state.db.find('letter_credits', 'insert')[0]!.payload).toEqual({
      user_id: PERSON.id,
      source: 'grant',
    });

    expect(await actions.setPlanAction(PERSON.id, { plan: 'atelier', months: null })).toEqual({
      ok: true,
    });
    expect(state.db.find('subscriptions', 'upsert')[0]!.payload).toMatchObject({
      user_id: PERSON.id,
      plan_id: 'atelier',
      status: 'active',
      current_period_end: null,
      provider: 'admin',
    });

    state.db.respond('subscriptions:update', ok([{ id: 's' }]), ok([]));
    expect(await actions.endPlanAction(PERSON.id)).toEqual({ ok: true });
    expect(state.db.find('subscriptions', 'update')[0]!.filters).toContainEqual([
      'eq',
      'provider',
      'admin',
    ]);
    expect(await actions.endPlanAction(PERSON.id)).toEqual({ ok: false, code: 'notFound' });
  });

  it('says when there is no such account', async () => {
    state.db.users.delete(PERSON.id);
    const missing = { ok: false, code: 'notFound' };
    expect(await actions.setBlockedAction(PERSON.id, true)).toEqual(missing);
    expect(await actions.grantLetterAction(PERSON.id)).toEqual(missing);
    expect(logged()).toEqual([]);
  });
});

describe('letters', () => {
  it('closes a letter: its link is erased, and the log names the letter and its sender', async () => {
    state.db.respond(
      'letters:select',
      ok({ id: LETTER, owner_id: PERSON.id, status: 'published', revoked_at: null }),
    );
    expect(await actions.closeLetterAction(LETTER)).toEqual({ ok: true });
    expect(state.db.find('letters', 'update')[0]!.payload).toMatchObject({
      status: 'revoked',
      public_token_hash: null,
      token_ciphertext: null,
      closed_by_admin_at: expect.any(String),
    });
    expect(logged()).toEqual([
      {
        admin_id: ADMIN.id,
        action: 'close_letter',
        target_user: PERSON.id,
        target_letter: LETTER,
      },
    ]);
  });

  it('does not close a draft: it has no link', async () => {
    state.db.respond('letters:select', ok({ id: LETTER, owner_id: PERSON.id, status: 'draft' }));
    expect(await actions.closeLetterAction(LETTER)).toEqual({ ok: false, code: 'invalid' });
    expect(logged()).toEqual([]);
  });

  it('finds a reported link by its hash; the token itself is not sent', async () => {
    state.db.respond('letters:select', ok({ id: LETTER }));
    expect(await actions.findLetterAction(`https://maktora.example/en/letter/${TOKEN}`)).toEqual({
      ok: true,
      id: LETTER,
    });
    const [query] = state.db.find('letters', 'select');
    expect(query!.filters).toEqual([['eq', 'public_token_hash', hashTokenForQuery(TOKEN)]]);
    expect(await actions.findLetterAction(TOKEN)).toEqual({ ok: false, code: 'notFound' });
  });
});
