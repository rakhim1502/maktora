// @vitest-environment node
/**
 * The scheduled delivery job (/api/cron/deliver): who may call it, which
 * letters it emails, and that every email goes out at most once.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encryptToken, generateToken } from '@/lib/security/tokens';
import { fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';

const KEY = Buffer.alloc(32, 9);
const SECRET = 'cron-secret-for-tests-0123456789';
const OWNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LETTER = '22222222-2222-4222-8222-222222222222';

const state = { admin: null as unknown as FakeSupabase };
const sendEmail = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.admin.client }));
vi.mock('@/features/notifications/server/send-email', () => ({ sendEmail }));
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) =>
    locale === 'en' ? `/en${href}` : href,
}));

const call = async (authorization?: string) => {
  // Imported on first use: a top-level `await import` of this route trips
  // Vitest's suite collection (it reports "failed to find the current suite").
  const { GET } = await import('@/app/api/cron/deliver/route');
  return GET(
    new NextRequest('https://maktora.example/api/cron/deliver', {
      headers: authorization ? { authorization } : {},
    }),
  );
};

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', KEY.toString('base64'));
  vi.stubEnv('CRON_SECRET', SECRET);
  state.admin = fakeSupabase();
  sendEmail.mockReset();
  sendEmail.mockResolvedValue({ status: 'sent', providerMessageId: 'm1' });
});
afterEach(() => vi.unstubAllEnvs());

describe('scheduled delivery', () => {
  it('refuses callers without the cron secret, and refuses everyone when none is set', async () => {
    expect((await call()).status).toBe(401);
    expect((await call('Bearer wrong')).status).toBe(401);
    vi.stubEnv('CRON_SECRET', '');
    expect((await call('Bearer ')).status).toBe(401);
    expect(state.admin.queries).toHaveLength(0);
  });

  it('emails due letters their link, decrypted only here, and records delivery', async () => {
    const token = generateToken();
    state.admin.respond(
      'letters:select',
      ok([
        {
          id: LETTER,
          owner_id: OWNER,
          token_ciphertext: encryptToken(token, KEY, LETTER),
          recipient_name: 'Leyla',
          recipient_email: 'leyla@example.com',
          sender_display_name: null,
          lock_type: 'none',
          delivery_attempts: 0,
        },
      ]),
      ok([]),
    );
    state.admin.respond('profiles:select', ok([{ id: OWNER, locale: 'en', display_name: 'Amir' }]));

    const response = await call(`Bearer ${SECRET}`);

    expect(await response.json()).toEqual({ delivered: 1, failed: 0, notified: 0, reminded: 0 });
    const [due] = state.admin.find('letters', 'select');
    expect(due!.filters).toContainEqual(['eq', 'delivery_channel', 'email']);
    expect(due!.filters).toContainEqual(['is', 'delivered_at', null]);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'leyla@example.com',
        kind: 'letter.forYou',
        idempotencyKey: `letter-for-you-${LETTER}`,
      }),
    );
    expect(JSON.stringify(sendEmail.mock.calls[0]![0])).toContain(`/en/letter/${token}`);
    expect(state.admin.find('letters', 'update')[0]!.payload).toHaveProperty('delivered_at');
  });

  it('counts a failed send as an attempt, so it is retried a few times only', async () => {
    sendEmail.mockResolvedValue({ status: 'failed', error: 'provider down' });
    state.admin.respond(
      'letters:select',
      ok([
        {
          id: LETTER,
          owner_id: OWNER,
          token_ciphertext: encryptToken(generateToken(), KEY, LETTER),
          recipient_name: 'Leyla',
          recipient_email: 'leyla@example.com',
          sender_display_name: 'Amir',
          lock_type: 'password',
          delivery_attempts: 2,
        },
      ]),
      ok([]),
    );
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({
      delivered: 0,
      failed: 1,
      notified: 0,
      reminded: 0,
    });
    expect(state.admin.find('letters', 'update')[0]!.payload).toEqual({ delivery_attempts: 3 });
  });

  it('tells the sender their letter is open, once, even if two runs overlap', async () => {
    state.admin.users.set(OWNER, { id: OWNER, email: 'amir@example.com' });
    const revealed = [{ id: LETTER, owner_id: OWNER, recipient_name: 'Leyla' }];
    state.admin.respond('letters:select', ok([]), ok(revealed));
    state.admin.respond('letters:update', ok({ id: LETTER }));

    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({
      delivered: 0,
      failed: 0,
      notified: 1,
      reminded: 0,
    });
    const [claim] = state.admin.find('letters', 'update');
    expect(claim!.filters).toContainEqual(['is', 'reveal_notified_at', null]);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'amir@example.com', kind: 'letter.revealed' }),
    );

    // The other run finds the letter already claimed and sends nothing.
    sendEmail.mockClear();
    state.admin.respond('letters:select', ok([]), ok(revealed));
    state.admin.respond('letters:update', ok(null));
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({
      delivered: 0,
      failed: 0,
      notified: 0,
      reminded: 0,
    });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('reminds senders who asked, the evening before, once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 21 December 19:30 in Tashkent; the letter opens the next morning at 09:00.
    vi.setSystemTime(new Date('2026-12-21T14:30:00Z'));
    try {
      state.admin.users.set(OWNER, { id: OWNER, email: 'amir@example.com' });
      const upcoming = {
        id: LETTER,
        owner_id: OWNER,
        recipient_name: 'Leyla',
        sender_display_name: null,
        scheduled_at: '2026-12-22T04:00:00Z',
        reveal_timezone: 'Asia/Tashkent',
      };
      state.admin.respond('letters:select', ok([]), ok([]), ok([upcoming]));
      state.admin.respond(
        'profiles:select',
        ok([{ id: OWNER, locale: 'uz', display_name: 'Amir' }]),
      );
      state.admin.respond('letters:update', ok({ id: LETTER }));

      expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ reminded: 1 });
      const scan = state.admin.find('letters', 'select')[2]!;
      expect(scan.filters).toContainEqual(['is', 'reminder_sent_at', null]);
      expect(scan.filters).toContainEqual(['is', 'first_opened_at', null]);
      // (The other profiles read is the notifier asking where the sender reads.)
      const wanting = state.admin
        .find('profiles', 'select')
        .find((q) => q.filters.some((f) => f[1] === 'notify_before_reveal'))!;
      expect(wanting.filters).toContainEqual(['eq', 'notify_before_reveal', true]);
      const [claim] = state.admin.find('letters', 'update');
      expect(claim!.filters).toContainEqual(['is', 'reminder_sent_at', null]);
      expect(sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'amir@example.com', kind: 'letter.reminder' }),
      );
      expect(JSON.stringify(sendEmail.mock.calls[0]![0])).toContain(`/create/${LETTER}/letter`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends no reminder to senders who did not ask, nor before the evening', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
    try {
      const upcoming = {
        id: LETTER,
        owner_id: OWNER,
        recipient_name: 'Leyla',
        sender_display_name: null,
        scheduled_at: '2026-12-22T04:00:00Z',
        reveal_timezone: 'Asia/Tashkent',
      };
      // Asked, but it is still the morning before.
      state.admin.respond('letters:select', ok([]), ok([]), ok([upcoming]));
      state.admin.respond(
        'profiles:select',
        ok([{ id: OWNER, locale: 'uz', display_name: 'Amir' }]),
      );
      expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ reminded: 0 });

      // The evening, but the sender never asked (no profile matches the filter).
      vi.setSystemTime(new Date('2026-12-21T14:30:00Z'));
      state.admin.respond('letters:select', ok([]), ok([]), ok([upcoming]));
      state.admin.respond('profiles:select', ok([]));
      expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ reminded: 0 });
      expect(state.admin.find('letters', 'update')).toHaveLength(0);
      expect(sendEmail).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
