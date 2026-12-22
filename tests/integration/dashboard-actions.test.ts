// @vitest-environment node
/**
 * The dashboard's server actions (D2–D6 menu): link, archive, delete and
 * duplicate, against recording stand-ins for Supabase. Ownership itself is
 * enforced by RLS (dashboard-database.test.ts); these tests check that each
 * action proves it before using server powers, and pins every server write
 * to the owner.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashTokenForQuery } from '@/lib/security/tokens';
import { err, fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';

const USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'amir@example.com' };
const LETTER = '22222222-2222-4222-8222-222222222222';
const COPY = '44444444-4444-4444-8444-444444444444';
const MEDIA = '33333333-3333-4333-8333-333333333333';
const KEY = Buffer.alloc(32, 7);

const state = {
  user: USER as typeof USER | null,
  rateLimited: false,
  sealed: null as null | { status: string; url: string | null },
  db: null as unknown as FakeSupabase,
  admin: null as unknown as FakeSupabase,
};

vi.mock('@/lib/auth/session', () => ({ getCurrentUser: async () => state.user }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => state.db.client,
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.admin.client }));
vi.mock('@/features/security/server/rate-limit', () => ({
  RATE_LIMITS: new Proxy({}, { get: (_t, name) => ({ name }) }),
  checkRateLimit: async () => !state.rateLimited,
}));
vi.mock('@/features/letters/server/queries', () => ({ MEDIA_BUCKET: 'letter-media' }));
vi.mock('@/features/letters/server/sealed', () => ({
  loadSealedLetter: async () => state.sealed,
}));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'en' }));

const actions = await import('@/features/dashboard/server/actions');

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', KEY.toString('base64'));
  state.user = USER;
  state.rateLimited = false;
  state.sealed = null;
  state.db = fakeSupabase();
  state.admin = fakeSupabase();
});
afterEach(() => vi.unstubAllEnvs());

const own = (status: string, opened = false) =>
  ok({
    id: LETTER,
    owner_id: USER.id,
    status,
    first_opened_at: opened ? '2026-12-18T10:00:00Z' : null,
  });

describe('every dashboard action', () => {
  it('refuses malformed ids, signed-out visitors and too many requests before any query', async () => {
    expect(await actions.revokeLinkAction('not-a-uuid')).toEqual({ ok: false, code: 'invalid' });
    expect(await actions.setArchivedAction(LETTER, 'yes')).toEqual({ ok: false, code: 'invalid' });
    state.user = null;
    for (const run of [
      () => actions.copyLinkAction(LETTER),
      () => actions.revokeLinkAction(LETTER),
      () => actions.regenerateLinkAction(LETTER),
      () => actions.setArchivedAction(LETTER, true),
      () => actions.deleteLetterAction(LETTER),
      () => actions.duplicateLetterAction(LETTER),
    ]) {
      expect(await run()).toEqual({ ok: false, code: 'sessionExpired' });
    }
    state.user = USER;
    state.rateLimited = true;
    expect(await actions.revokeLinkAction(LETTER)).toEqual({ ok: false, code: 'rateLimited' });
    expect(await actions.duplicateLetterAction(LETTER)).toEqual({ ok: false, code: 'rateLimited' });
    expect(state.db.queries).toHaveLength(0);
    expect(state.admin.queries).toHaveLength(0);
  });
});

describe('links', () => {
  it('gives the owner their sealed letter’s link, and nothing for a draft', async () => {
    state.sealed = { status: 'published', url: 'https://maktora.example/en/letter/abc' };
    expect(await actions.copyLinkAction(LETTER)).toEqual({
      ok: true,
      url: 'https://maktora.example/en/letter/abc',
    });
    state.sealed = { status: 'draft', url: null };
    expect(await actions.copyLinkAction(LETTER)).toEqual({ ok: false, code: 'invalid' });
    state.sealed = null;
    expect(await actions.copyLinkAction(LETTER)).toEqual({ ok: false, code: 'notFound' });
  });

  it('revokes only a letter the user can see, erasing its secrets, pinned to the owner', async () => {
    state.db.respond('letters:select', ok(null));
    expect(await actions.revokeLinkAction(LETTER)).toEqual({ ok: false, code: 'notFound' });
    expect(state.admin.queries).toHaveLength(0);

    state.db.respond('letters:select', own('published', true));
    expect(await actions.revokeLinkAction(LETTER)).toEqual({ ok: true });
    const [update] = state.admin.find('letters', 'update');
    expect(update!.payload).toMatchObject({
      status: 'revoked',
      public_token_hash: null,
      token_ciphertext: null,
    });
    expect(update!.filters).toContainEqual(['eq', 'owner_id', USER.id]);
    expect(update!.filters).toContainEqual(['eq', 'status', 'published']);
  });

  it('does not "revoke" a draft, and revoking twice is harmless', async () => {
    state.db.respond('letters:select', own('draft'));
    expect(await actions.revokeLinkAction(LETTER)).toEqual({ ok: false, code: 'invalid' });
    state.db.respond('letters:select', own('revoked'));
    expect(await actions.revokeLinkAction(LETTER)).toEqual({ ok: true });
    expect(state.admin.queries).toHaveLength(0);
  });

  it('replaces the link with a fresh one, storing only its hash and ciphertext', async () => {
    state.db.respond('letters:select', own('revoked'));
    state.admin.respond('letters:update', ok({ id: LETTER }));
    const result = await actions.regenerateLinkAction(LETTER);
    expect(result.ok).toBe(true);
    const url = (result as { url: string }).url;
    expect(url).toMatch(/^https:\/\/maktora\.example\/en\/letter\//u);
    const token = url.split('/').pop()!;
    const [update] = state.admin.find('letters', 'update');
    const payload = update!.payload as Record<string, unknown>;
    expect(payload).toMatchObject({ status: 'published', revoked_at: null });
    expect(payload.public_token_hash).toBe(hashTokenForQuery(token));
    expect(JSON.stringify(payload)).not.toContain(token);
    expect(update!.filters).toContainEqual(['eq', 'owner_id', USER.id]);
  });

  it('says so when Maktora closed the letter (the database refuses a new link)', async () => {
    state.db.respond('letters:select', own('revoked'));
    state.admin.respond('letters:update', err('23514'));
    expect(await actions.regenerateLinkAction(LETTER)).toEqual({
      ok: false,
      code: 'closedByMaktora',
    });
  });

  it('cannot give a draft a link, and says so when the key is missing', async () => {
    state.db.respond('letters:select', own('draft'));
    expect(await actions.regenerateLinkAction(LETTER)).toEqual({ ok: false, code: 'invalid' });
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', '');
    state.db.respond('letters:select', own('published'));
    expect(await actions.regenerateLinkAction(LETTER)).toEqual({ ok: false, code: 'unavailable' });
    expect(state.admin.queries).toHaveLength(0);
  });
});

describe('archive and delete', () => {
  it('puts a letter away and back as the user (RLS), not the server', async () => {
    state.db.respond('letters:update', ok({ id: LETTER }), ok(null));
    expect(await actions.setArchivedAction(LETTER, true)).toEqual({ ok: true });
    expect(await actions.setArchivedAction(LETTER, false)).toEqual({ ok: false, code: 'notFound' });
    const [first, second] = state.db.find('letters', 'update');
    expect((first!.payload as { archived_at: string | null }).archived_at).not.toBeNull();
    expect(second!.payload).toEqual({ archived_at: null });
    expect(state.admin.queries).toHaveLength(0);
  });

  it('deletes as the user, then removes only files inside the letter’s own folder', async () => {
    state.db.respond(
      'letter_media:select',
      ok([
        { storage_path: `${USER.id}/${LETTER}/a.jpg` },
        { storage_path: `someone-else/${LETTER}/b.jpg` },
      ]),
    );
    state.db.respond('letters:delete', ok({ id: LETTER }));
    expect(await actions.deleteLetterAction(LETTER)).toEqual({ ok: true });
    expect(state.admin.bucket.remove).toHaveBeenCalledWith([`${USER.id}/${LETTER}/a.jpg`]);
  });

  it('removes no files when the letter is not the user’s', async () => {
    state.db.respond('letter_media:select', ok([]));
    state.db.respond('letters:delete', ok(null));
    expect(await actions.deleteLetterAction(LETTER)).toEqual({ ok: false, code: 'notFound' });
    expect(state.admin.bucket.remove).not.toHaveBeenCalled();
  });
});

describe('duplicate', () => {
  it('copies words, look, files and surprise into a new draft — never the link, lock or time', async () => {
    state.db.respond(
      'letters:select',
      ok({
        id: LETTER,
        occasion: 'birthday',
        occasion_custom: null,
        recipient_name: 'Leyla',
        title: 'Salom',
        signature: 'Amir',
        sender_display_name: 'Amir',
        font_style: 'serif',
        template_id: 't1',
        theme_overrides: { wax: 'gold' },
      }),
    );
    state.db.respond(
      'letter_chapters:select',
      ok([
        {
          title: null,
          content: {
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'Salom' }] },
              { type: 'photo', attrs: { mediaId: MEDIA } },
            ],
          },
          sort_order: 0,
        },
      ]),
    );
    state.db.respond(
      'letter_media:select',
      ok([
        {
          id: MEDIA,
          media_type: 'photo',
          storage_path: `${USER.id}/${LETTER}/${MEDIA}.jpg`,
          original_filename: 'a.jpg',
          mime_type: 'image/jpeg',
          file_size: 10,
          width: 1,
          height: 1,
          duration_seconds: null,
          caption: null,
          transcript: null,
          sort_order: 0,
        },
      ]),
    );
    state.db.respond('letter_surprises:select', ok({ kind: 'note', content: 'x', reveal: 'end' }));
    state.db.respond('letters:insert', ok({ id: COPY }));

    expect(await actions.duplicateLetterAction(LETTER)).toEqual({ ok: true, id: COPY });

    const [created] = state.db.find('letters', 'insert');
    const payload = created!.payload as Record<string, unknown>;
    expect(payload).toMatchObject({ owner_id: USER.id, current_step: 3, recipient_name: 'Leyla' });
    for (const key of ['status', 'lock_type', 'password_hash', 'scheduled_at', 'public_token_hash'])
      expect(payload).not.toHaveProperty(key);

    const [from, to] = state.admin.bucket.copy.mock.calls[0]!;
    expect(from).toBe(`${USER.id}/${LETTER}/${MEDIA}.jpg`);
    expect(to).toMatch(new RegExp(`^${USER.id}/${COPY}/[0-9a-f-]{36}\\.jpg$`, 'u'));
    const [mediaRow] = state.admin.find('letter_media', 'insert');
    const newMediaId = (mediaRow!.payload as { id: string }).id;
    expect(mediaRow!.payload).toMatchObject({ letter_id: COPY, owner_id: USER.id });

    const [pages] = state.db.find('letter_chapters', 'insert');
    expect(JSON.stringify(pages!.payload)).toContain(newMediaId);
    expect(JSON.stringify(pages!.payload)).not.toContain(MEDIA);
    expect(state.db.find('letter_surprises', 'insert')[0]!.payload).toMatchObject({
      letter_id: COPY,
      kind: 'note',
    });
  });

  it('removes the half-made copy if its pages cannot be written', async () => {
    state.db.respond('letters:select', ok({ id: LETTER, theme_overrides: null }));
    state.db.respond('letter_chapters:select', ok([]));
    state.db.respond('letter_media:select', ok([]));
    state.db.respond('letters:insert', ok({ id: COPY }));
    state.db.respond('letter_chapters:insert', err('42501'));
    expect(await actions.duplicateLetterAction(LETTER)).toEqual({ ok: false, code: 'generic' });
    const [cleanup] = state.db.find('letters', 'delete');
    expect(cleanup!.filters).toContainEqual(['eq', 'id', COPY]);
  });
});
