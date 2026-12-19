// @vitest-environment node
/**
 * The retention job (/api/cron/housekeeping): only the cron may call it, and
 * it deletes opened letters past each sender's chosen period, files included,
 * never anything under "never".
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';

const SECRET = 'cron-secret-for-tests-0123456789';
const OWNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LETTER = '22222222-2222-4222-8222-222222222222';

const state = { admin: null as unknown as FakeSupabase };
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.admin.client }));

const call = async (authorization?: string) => {
  const { GET } = await import('@/app/api/cron/housekeeping/route');
  return GET(
    new NextRequest('https://maktora.example/api/cron/housekeeping', {
      headers: authorization ? { authorization } : {},
    }),
  );
};

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('CRON_SECRET', SECRET);
  state.admin = fakeSupabase();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('retention housekeeping', () => {
  it('refuses callers without the cron secret', async () => {
    expect((await call()).status).toBe(401);
    expect((await call('Bearer nope')).status).toBe(401);
    expect(state.admin.queries).toHaveLength(0);
  });

  it('deletes letters opened before the cutoff, then only their own files', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
    // one_year: nobody; after_open_30d: one sender with one old letter.
    state.admin.respond('profiles:select', ok([]), ok([{ id: OWNER }]));
    state.admin.respond(
      'letters:select',
      ok([
        {
          id: LETTER,
          owner_id: OWNER,
          letter_media: [
            { storage_path: `${OWNER}/${LETTER}/photo.jpg` },
            { storage_path: `someone-else/${LETTER}/x.jpg` },
          ],
        },
      ]),
    );
    state.admin.respond('letters:delete', ok({ id: LETTER }));

    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ deleted: 1, failed: 0 });

    const policies = state.admin.find('profiles', 'select').map((q) => q.filters);
    expect(policies).toEqual([
      [['eq', 'retention_policy', 'one_year']],
      [['eq', 'retention_policy', 'after_open_30d']],
    ]);
    const [scan] = state.admin.find('letters', 'select');
    expect(scan!.filters).toContainEqual(['lt', 'first_opened_at', '2026-11-19T12:00:00.000Z']);
    const [removed] = state.admin.find('letters', 'delete');
    expect(removed!.filters).toContainEqual(['eq', 'owner_id', OWNER]);
    expect(state.admin.bucket.remove).toHaveBeenCalledWith([`${OWNER}/${LETTER}/photo.jpg`]);
  });

  it('keeps everything when no sender chose a period', async () => {
    state.admin.respond('profiles:select', ok([]), ok([]));
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ deleted: 0, failed: 0 });
    expect(state.admin.find('letters', 'delete')).toHaveLength(0);
    expect(state.admin.bucket.remove).not.toHaveBeenCalled();
  });
});
