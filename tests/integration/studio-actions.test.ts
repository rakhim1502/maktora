// @vitest-environment node
/**
 * The studio's server actions — drafts, locks, uploads and sealing — against
 * recording stand-ins for Supabase (see tests/support/fake-supabase.ts).
 * What RLS and the database triggers allow is tested separately on a real
 * Postgres (studio-database.test.ts); these tests check what each action
 * checks, writes and answers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanLimits } from '@/config/plans';
import type { Entitlements } from '@/features/billing/entitlements';
import { docFromText } from '@/features/letters/document';
import { blankDraft, type StudioDraft } from '@/features/letters/model';
import { decryptToken, hashTokenForQuery, isWellFormedToken } from '@/lib/security/tokens';
import { err, fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';

const USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'amir@example.com' };
const LETTER = '22222222-2222-4222-8222-222222222222';
const PAGE = '11111111-1111-4111-8111-111111111111';
const MEDIA = '33333333-3333-4333-8333-333333333333';
const KEY = Buffer.alloc(32, 7);

const LIMITS: PlanLimits = {
  lettersPerPeriod: null,
  photosPerLetter: 2,
  voiceNoteSeconds: 120,
  film: false,
  hiddenPage: true,
  locksAndScheduling: true,
  atelierTemplates: true,
  analytics: true,
  linkLifetimeDays: null,
};

const state = {
  user: USER as typeof USER | null,
  rateLimited: false,
  draft: null as StudioDraft | null,
  entitlements: null as unknown as Entitlements,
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
vi.mock('@/features/profiles/server/queries', () => ({
  getOwnProfile: async () => ({ display_name: 'Amir', locale: 'uz', timezone: 'Asia/Tashkent' }),
}));
vi.mock('@/features/billing/server/entitlements', () => ({
  getEntitlements: async () => state.entitlements,
}));
// (Not importOriginal: loading the real module here breaks Vitest's suite setup.)
vi.mock('@/features/letters/server/queries', () => ({
  MEDIA_BUCKET: 'letter-media',
  loadStudioDraft: async () => state.draft,
}));
const delivery = vi.hoisted(() => ({
  deliverLetterEmail: vi.fn(async () => 'emailNow' as const),
}));
vi.mock('@/features/letters/server/delivery', () => delivery);
const notify = vi.hoisted(() => ({
  notifyOwner: vi.fn(async () => ({ channel: 'email' as const, result: null })),
}));
vi.mock('@/features/notifications/server/notify-owner', () => notify);
vi.mock('next-intl/server', () => ({ getLocale: async () => 'uz' }));
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) =>
    locale === 'en' ? `/en${href}` : href,
}));

const { createDraftAction, saveDraftAction, removePageAction, saveSurpriseAction } =
  await import('@/features/letters/server/actions');
const { saveLockAction } = await import('@/features/letters/server/lock-actions');
const { requestUploadAction, completeUploadAction, deleteMediaAction } =
  await import('@/features/media/server/media-actions');
const { publishLetterAction } = await import('@/features/letters/server/publish-actions');
const { verifyLockAnswer, verifyLockPassword } = await import('@/features/letters/server/secrets');

function readyDraft(fields: Partial<StudioDraft> = {}): StudioDraft {
  return blankDraft(LETTER, {
    recipientName: 'Leyla',
    pages: [{ id: PAGE, content: docFromText('O‘n yil oldin…') }],
    ...fields,
  });
}

const entitlements = (fields: Partial<Entitlements> = {}): Entitlements => ({
  plan: 'maktubdosh',
  limits: LIMITS,
  source: 'preBilling',
  canPublish: true,
  unusedCredits: 0,
  label: 'maktubdosh',
  ...fields,
});

const draftRow = (fields: object = {}) =>
  ok({ version: 4, status: 'draft', first_opened_at: null, current_step: 3, ...fields });

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', KEY.toString('base64'));
  state.user = USER;
  state.rateLimited = false;
  state.draft = readyDraft();
  state.entitlements = entitlements();
  state.db = fakeSupabase();
  state.admin = fakeSupabase();
  delivery.deliverLetterEmail.mockClear();
  notify.notifyOwner.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// ── Drafts ───────────────────────────────────────────────────────────────────

describe('creating a draft', () => {
  it('creates the letter as its owner, with the chosen template, wax and a first page', async () => {
    state.db.respond('templates:select', ok({ id: 'tpl-1' }));
    state.db.respond('letters:insert', ok({ id: LETTER, version: 1 }));

    const result = await createDraftAction({
      templateSlug: 'oq-ahd',
      wax: 'gold',
      occasion: 'birthday',
    });

    expect(result).toEqual({ ok: true, id: LETTER, version: 1 });
    expect(state.db.find('letters', 'insert')[0]!.payload).toMatchObject({
      owner_id: USER.id,
      template_id: 'tpl-1',
      theme_overrides: { wax: 'gold' },
      occasion: 'birthday',
      occasion_custom: null,
    });
    expect(state.db.find('letter_chapters', 'insert')[0]!.payload).toMatchObject({
      letter_id: LETTER,
      sort_order: 0,
    });
  });

  it('ignores an unknown wax and stores a custom occasion, tidied', async () => {
    state.db.respond('letters:insert', ok({ id: LETTER, version: 1 }));
    await createDraftAction({ wax: 'neon', occasionCustom: '  Ishga   qabul  ' });
    expect(state.db.find('letters', 'insert')[0]!.payload).toMatchObject({
      theme_overrides: {},
      occasion: 'custom',
      occasion_custom: 'Ishga qabul',
    });
  });

  it('removes the letter again if its first page cannot be created', async () => {
    state.db.respond('letters:insert', ok({ id: LETTER, version: 1 }));
    state.db.respond('letter_chapters:insert', err('500'));
    expect(await createDraftAction({})).toEqual({ ok: false, code: 'generic' });
    expect(state.db.find('letters', 'delete')[0]!.filters).toEqual([['eq', 'id', LETTER]]);
  });

  it('refuses signed-out and rate-limited senders before touching the database', async () => {
    state.user = null;
    expect(await createDraftAction({})).toEqual({ ok: false, code: 'sessionExpired' });
    state.user = USER;
    state.rateLimited = true;
    expect(await createDraftAction({})).toEqual({ ok: false, code: 'rateLimited' });
    expect(state.db.queries).toHaveLength(0);
  });
});

describe('autosave', () => {
  it('writes only the changed fields, guarded by the version the studio saw', async () => {
    state.db.respond('letters:select', draftRow());
    state.db.respond('letters:update', ok({ version: 5 }));

    const result = await saveDraftAction(LETTER, 4, {
      recipientName: '  Leyla ',
      pages: [{ id: PAGE, content: docFromText('Salom') }],
    });

    expect(result).toEqual({ ok: true, version: 5 });
    const [page] = state.db.find('letter_chapters', 'update');
    expect(page!.filters).toEqual([
      ['eq', 'id', PAGE],
      ['eq', 'letter_id', LETTER],
    ]);
    const [letter] = state.db.find('letters', 'update');
    expect(letter!.payload).toEqual({ recipient_name: 'Leyla' });
    expect(letter!.filters).toContainEqual(['eq', 'version', 4]);
  });

  it('names the letter by the first sentence of its first page', async () => {
    state.db.respond('letters:select', draftRow());
    state.db.respond(
      'letter_chapters:select',
      ok({ content: docFromText('Bugun seni o‘ylab uyg‘ondim. Tushimda bog‘ edi.') }),
    );
    state.db.respond('letters:update', ok({ version: 5 }));
    await saveDraftAction(LETTER, 4, { pages: [{ id: PAGE, content: docFromText('x') }] });
    const [first] = state.db.find('letter_chapters', 'select');
    expect(first!.filters).toContainEqual(['eq', 'letter_id', LETTER]);
    expect(first!.filters).toContainEqual(['order', 'sort_order']);
    expect(state.db.find('letters', 'update')[0]!.payload).toMatchObject({
      title: 'Bugun seni o‘ylab uyg‘ondim',
    });
  });

  it('stores a scheduled reveal in UTC with its time zone', async () => {
    state.db.respond('letters:select', draftRow());
    state.db.respond('letters:update', ok({ version: 5 }));
    await saveDraftAction(LETTER, 4, {
      schedule: { date: '2026-12-31', time: '23:30', timeZone: 'Asia/Tashkent' },
    });
    expect(state.db.find('letters', 'update')[0]!.payload).toEqual({
      scheduled_at: '2026-12-31T18:30:00.000Z',
      reveal_timezone: 'Asia/Tashkent',
    });
  });

  it('reports a conflict, with the newer version, instead of overwriting', async () => {
    state.db.respond('letters:select', draftRow({ version: 7 }));
    expect(await saveDraftAction(LETTER, 4, { signature: 'Amir' })).toEqual({
      ok: false,
      code: 'conflict',
      version: 7,
    });
    expect(state.db.find('letters', 'update')).toHaveLength(0);
  });

  it('reports a conflict when another save wins the race', async () => {
    state.db.respond('letters:select', draftRow());
    state.db.respond('letters:update', ok(null));
    expect(await saveDraftAction(LETTER, 4, { signature: 'Amir' })).toEqual({
      ok: false,
      code: 'conflict',
    });
  });

  it('refuses changes once the letter is opened or revoked', async () => {
    state.db.respond('letters:select', draftRow({ first_opened_at: '2026-12-18T08:00:00Z' }));
    expect(await saveDraftAction(LETTER, 4, { signature: 'Amir' })).toEqual({
      ok: false,
      code: 'frozen',
    });
    state.db.respond('letters:select', draftRow({ status: 'revoked' }));
    expect(await saveDraftAction(LETTER, 4, { signature: 'Amir' })).toEqual({
      ok: false,
      code: 'frozen',
    });
  });

  it('turns the database’s frozen-after-opening refusal into "frozen"', async () => {
    state.db.respond('letters:select', draftRow());
    state.db.respond('letter_chapters:update', err('42501', 'letter already opened'));
    const result = await saveDraftAction(LETTER, 4, {
      pages: [{ id: PAGE, content: docFromText('x') }],
    });
    expect(result).toEqual({ ok: false, code: 'frozen' });
  });

  it('rejects unknown fields, rich content it does not allow, and another user’s letter', async () => {
    expect(await saveDraftAction(LETTER, 4, { owner_id: 'x' } as never)).toEqual({
      ok: false,
      code: 'invalid',
    });
    const heading = { type: 'doc', content: [{ type: 'heading' }] };
    expect(
      await saveDraftAction(LETTER, 4, { pages: [{ id: PAGE, content: heading as never }] }),
    ).toEqual({
      ok: false,
      code: 'invalid',
    });
    // RLS hides other people's letters, so they read as missing.
    state.db.respond('letters:select', ok(null));
    expect(await saveDraftAction(LETTER, 4, { signature: 'Amir' })).toEqual({
      ok: false,
      code: 'notFound',
    });
  });
});

describe('pages and surprise', () => {
  it('never removes the last page, and closes the gap after a removed one', async () => {
    const second = '44444444-4444-4444-8444-444444444444';
    const third = '55555555-5555-4555-8555-555555555555';
    state.db.respond('letter_chapters:select', ok([{ id: PAGE, sort_order: 0 }]));
    expect(await removePageAction(LETTER, PAGE)).toEqual({ ok: false, code: 'invalid' });

    state.db.respond(
      'letter_chapters:select',
      ok([
        { id: PAGE, sort_order: 0 },
        { id: second, sort_order: 1 },
        { id: third, sort_order: 2 },
      ]),
    );
    expect(await removePageAction(LETTER, second)).toEqual({ ok: true });
    const moves = state.db.find('letter_chapters', 'update');
    expect(moves.map((m) => [m.payload, m.filters[0]])).toEqual([
      [{ sort_order: 1 }, ['eq', 'id', third]],
    ]);
  });

  it('saves a timed surprise in the letter’s time zone, and removes it on "no surprise"', async () => {
    state.db.respond(
      'letters:select',
      ok({ reveal_timezone: 'Asia/Tashkent', first_opened_at: null }),
    );
    const result = await saveSurpriseAction(LETTER, {
      kind: 'inner_envelope',
      content: '  Kechki ovqat — soat 7 da. ',
      reveal: 'at_time',
      revealAt: { date: '2026-12-31', time: '20:00' },
      countdownTo: null,
      confirmFirst: false,
    });
    expect(result).toEqual({ ok: true });
    expect(state.db.find('letter_surprises', 'insert')[0]!.payload).toMatchObject({
      letter_id: LETTER,
      kind: 'inner_envelope',
      content: 'Kechki ovqat — soat 7 da.',
      reveal_at: '2026-12-31T15:00:00.000Z',
    });

    state.db.respond('letters:select', ok({ reveal_timezone: null, first_opened_at: null }));
    expect(await saveSurpriseAction(LETTER, null)).toEqual({ ok: true });
    expect(state.db.find('letter_surprises', 'delete')).toHaveLength(1);
  });
});

// ── Locks ────────────────────────────────────────────────────────────────────

describe('locks', () => {
  beforeEach(() => {
    state.db.respond(
      'letters:select',
      ok({ id: LETTER, lock_type: 'none', status: 'draft', first_opened_at: null }),
    );
    // Every update to a letter bumps its version (database trigger).
    state.admin.respond('letters:update', ok({ version: 8 }));
  });

  it('stores only an Argon2id hash of the password, never the password', async () => {
    const result = await saveLockAction(LETTER, { type: 'password', password: 'bizning-sir' });
    expect(result).toEqual({
      ok: true,
      lock: { type: 'password', hasPassword: true, question: null, hint: null, answerCount: 0 },
      version: 8,
    });
    const [update] = state.admin.find('letters', 'update');
    const stored = (update!.payload as { password_hash: string }).password_hash;
    expect(stored).toMatch(/^\$argon2id\$/u);
    expect(JSON.stringify(state.admin.queries)).not.toContain('bizning-sir');
    expect(await verifyLockPassword(stored, 'bizning-sir')).toBe(true);
    expect(await verifyLockPassword(stored, 'boshqa')).toBe(false);
    // Only on the owner's unopened letter.
    expect(update!.filters).toEqual([
      ['eq', 'id', LETTER],
      ['eq', 'owner_id', USER.id],
      ['is', 'first_opened_at', null],
    ]);
  });

  it('hashes each accepted answer once, ignoring case and spacing', async () => {
    const result = await saveLockAction(LETTER, {
      type: 'question',
      question: 'Biz qayerda tanishganmiz?',
      hint: '',
      answers: ['Samarqand', ' samarqand', 'Registon'],
    });
    expect(result).toMatchObject({
      ok: true,
      lock: { type: 'question', answerCount: 2, hint: null },
      version: 8,
    });
    const rows = state.admin.find('letter_lock_answers', 'insert')[0]!.payload as {
      answer_hash: string;
    }[];
    expect(rows).toHaveLength(2);
    const hashes = rows.map((r) => r.answer_hash);
    expect(await verifyLockAnswer(hashes, 'SAMARQAND ')).toBe(true);
    expect(await verifyLockAnswer(hashes, 'Buxoro')).toBe(false);
  });

  it('answers with the letter’s new version, so the next autosave is not a conflict', async () => {
    expect(await saveLockAction(LETTER, { type: 'none' })).toMatchObject({ ok: true, version: 8 });
  });

  it('refuses when the letter was opened between the check and the save', async () => {
    state.admin = fakeSupabase();
    state.admin.respond('letters:update', ok(null));
    expect(await saveLockAction(LETTER, { type: 'none' })).toEqual({ ok: false, code: 'frozen' });
    expect(state.admin.find('letter_lock_answers', 'delete')).toHaveLength(0);
  });

  it('refuses a lock on an opened letter, or someone else’s', async () => {
    state.db = fakeSupabase();
    state.db.respond(
      'letters:select',
      ok({ id: LETTER, lock_type: 'none', status: 'draft', first_opened_at: 'x' }),
    );
    expect(await saveLockAction(LETTER, { type: 'none' })).toEqual({ ok: false, code: 'frozen' });
    state.db.respond('letters:select', ok(null));
    expect(await saveLockAction(LETTER, { type: 'none' })).toEqual({ ok: false, code: 'notFound' });
    expect(state.admin.queries).toHaveLength(0);
  });
});

// ── Uploads ──────────────────────────────────────────────────────────────────

const photoRequest = {
  kind: 'photo' as const,
  mimeType: 'image/jpeg',
  size: 400_000,
  fileName: '../../IMG_0001<script>.jpg',
  width: 2000,
  height: 1500,
  durationSeconds: null,
};
const ownedRow = ok({ id: LETTER, owner_id: USER.id, status: 'draft', first_opened_at: null });

describe('requesting an upload', () => {
  it('records a pending row in the owner’s folder and signs one upload URL', async () => {
    state.db.respond('letters:select', ownedRow);
    state.db.respond('letter_media:select', ok([]));

    const result = await requestUploadAction(LETTER, photoRequest);

    expect(result).toMatchObject({ ok: true, contentType: 'image/jpeg' });
    if (!result.ok) return;
    const [row] = state.admin.find('letter_media', 'insert');
    const payload = row!.payload as Record<string, unknown>;
    expect(payload).toMatchObject({
      id: result.mediaId,
      letter_id: LETTER,
      owner_id: USER.id,
      media_type: 'photo',
      status: 'pending',
      storage_path: `${USER.id}/${LETTER}/${result.mediaId}.jpg`,
      duration_seconds: null,
    });
    expect(payload.original_filename).not.toMatch(/[/<>]/u);
    expect(state.admin.bucket.createSignedUploadUrl).toHaveBeenCalledWith(payload.storage_path);
  });

  it('rejects the wrong type, an oversized file, and a film the plan does not include', async () => {
    expect(
      await requestUploadAction(LETTER, { ...photoRequest, mimeType: 'image/svg+xml' }),
    ).toEqual({
      ok: false,
      code: 'uploadRejected',
    });
    expect(await requestUploadAction(LETTER, { ...photoRequest, size: 500 * 1024 * 1024 })).toEqual(
      {
        ok: false,
        code: 'uploadRejected',
      },
    );
    state.db.respond('letters:select', ownedRow);
    const film = {
      ...photoRequest,
      kind: 'video' as const,
      mimeType: 'video/mp4',
      size: 1_000_000,
      durationSeconds: 20,
    };
    expect(await requestUploadAction(LETTER, film)).toEqual({ ok: false, code: 'limit' });
    expect(state.admin.queries).toHaveLength(0);
  });

  it('stops at the plan’s photo limit and refuses a voice note longer than the plan allows', async () => {
    state.db.respond('letters:select', ownedRow);
    state.db.respond(
      'letter_media:select',
      ok([
        { id: 'a', media_type: 'photo', status: 'ready', storage_path: 'a', sort_order: 0 },
        { id: 'b', media_type: 'photo', status: 'pending', storage_path: 'b', sort_order: 1 },
      ]),
    );
    expect(await requestUploadAction(LETTER, photoRequest)).toEqual({ ok: false, code: 'limit' });

    state.db.respond('letters:select', ownedRow);
    const voice = {
      ...photoRequest,
      kind: 'audio' as const,
      mimeType: 'audio/webm',
      durationSeconds: 300,
    };
    expect(await requestUploadAction(LETTER, voice)).toEqual({ ok: false, code: 'limit' });
  });

  it('clears unfinished voice attempts but keeps the ready voice note until the new one passes', async () => {
    state.db.respond('letters:select', ownedRow);
    state.db.respond(
      'letter_media:select',
      ok([
        {
          id: 'ready',
          media_type: 'audio',
          status: 'ready',
          storage_path: 'u/l/ready.webm',
          sort_order: 0,
        },
        {
          id: 'stuck',
          media_type: 'audio',
          status: 'pending',
          storage_path: 'u/l/stuck.webm',
          sort_order: 1,
        },
      ]),
    );
    const voice = {
      ...photoRequest,
      kind: 'audio' as const,
      mimeType: 'audio/webm',
      durationSeconds: 40,
    };
    expect(await requestUploadAction(LETTER, voice)).toMatchObject({ ok: true });
    expect(state.admin.bucket.remove).toHaveBeenCalledWith(['u/l/stuck.webm']);
    expect(state.admin.bucket.remove).not.toHaveBeenCalledWith(['u/l/ready.webm']);
  });

  it('refuses uploads to an opened letter', async () => {
    state.db.respond(
      'letters:select',
      ok({ id: LETTER, owner_id: USER.id, status: 'published', first_opened_at: 'x' }),
    );
    expect(await requestUploadAction(LETTER, photoRequest)).toEqual({ ok: false, code: 'frozen' });
  });
});

describe('completing an upload', () => {
  const pending = ok({
    id: MEDIA,
    media_type: 'photo',
    mime_type: 'image/jpeg',
    storage_path: `${USER.id}/${LETTER}/${MEDIA}.jpg`,
    status: 'pending',
  });
  const stored = (bytes: number[], total: number) =>
    vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(new Uint8Array([...bytes, ...Array(64 - bytes.length).fill(0)]), {
          status: 206,
          headers: { 'content-range': `bytes 0-63/${total}` },
        }),
    );

  it('marks the file ready only when its real bytes match its type', async () => {
    const fetchStub = stored([0xff, 0xd8, 0xff, 0xe0], 380_000);
    vi.stubGlobal('fetch', fetchStub);
    state.db.respond('letter_media:select', pending);

    const result = await completeUploadAction(LETTER, MEDIA);

    expect(result).toMatchObject({
      ok: true,
      url: expect.stringContaining('https://storage.test/object/'),
    });
    expect(fetchStub.mock.calls[0]![1]).toEqual({ headers: { Range: 'bytes=0-63' } });
    expect(state.admin.find('letter_media', 'update')[0]!.payload).toEqual({
      status: 'ready',
      file_size: 380_000,
    });
  });

  it('deletes a file whose bytes are not what it claimed to be', async () => {
    vi.stubGlobal('fetch', stored([0x3c, 0x73, 0x76, 0x67], 2_000)); // "<svg"
    state.db.respond('letter_media:select', pending);

    expect(await completeUploadAction(LETTER, MEDIA)).toEqual({
      ok: false,
      code: 'uploadRejected',
    });
    expect(state.admin.bucket.remove).toHaveBeenCalledWith([`${USER.id}/${LETTER}/${MEDIA}.jpg`]);
    expect(state.admin.find('letter_media', 'update')[0]!.payload).toEqual({ status: 'failed' });
  });

  it('replaces the previous voice note only after the new one is verified', async () => {
    vi.stubGlobal('fetch', stored([0x1a, 0x45, 0xdf, 0xa3], 90_000)); // WebM
    state.db.respond(
      'letter_media:select',
      ok({
        id: MEDIA,
        media_type: 'audio',
        mime_type: 'audio/webm',
        storage_path: 'u/l/new.webm',
        status: 'pending',
      }),
    );
    state.admin.respond('letter_media:select', ok([{ id: 'old', storage_path: 'u/l/old.webm' }]));

    expect(await completeUploadAction(LETTER, MEDIA)).toMatchObject({ ok: true });
    expect(state.admin.bucket.remove).toHaveBeenCalledWith(['u/l/old.webm']);
    expect(state.admin.find('letter_media', 'delete')[0]!.filters).toEqual([['eq', 'id', 'old']]);
  });

  it('removes media as the owner, file and row', async () => {
    state.db.respond('letter_media:select', ok({ storage_path: 'u/l/m.jpg' }));
    expect(await deleteMediaAction(LETTER, MEDIA)).toEqual({ ok: true });
    expect(state.db.find('letter_media', 'delete')).toHaveLength(1);
    expect(state.db.bucket.remove).toHaveBeenCalledWith(['u/l/m.jpg']);
  });
});

// ── Sealing ──────────────────────────────────────────────────────────────────

describe('sealing a letter', () => {
  it('stores the link’s hash and an encrypted copy, never the link itself', async () => {
    state.admin.respond('letters:update', ok({ id: LETTER }));

    const result = await publishLetterAction(LETTER, { notifyOnOpen: true });

    expect(result).toEqual({ ok: true, delivery: 'link' });
    const [seal] = state.admin.find('letters', 'update');
    const payload = seal!.payload as Record<string, string | null>;
    const token = decryptToken(payload.token_ciphertext!, KEY, LETTER);
    expect(token && isWellFormedToken(token)).toBe(true);
    expect(payload.public_token_hash).toBe(hashTokenForQuery(token!));
    expect(JSON.stringify(payload)).not.toContain(token!);
    expect(payload).toMatchObject({ status: 'published', notify_on_open: true, expires_at: null });
    // Only the owner's unopened draft can be sealed.
    expect(seal!.filters).toEqual([
      ['eq', 'id', LETTER],
      ['eq', 'owner_id', USER.id],
      ['eq', 'status', 'draft'],
      ['is', 'first_opened_at', null],
    ]);
    // The sealed note goes to the owner, by email or the bot (notifyOwner decides).
    expect(notify.notifyOwner).toHaveBeenCalledWith(
      expect.anything(),
      USER.id,
      'letter.sealed',
      expect.objectContaining({
        kind: 'sealed',
        delivery: 'link',
        studioUrl: expect.stringMatching(/\/sent$/u),
      }),
    );
  });

  it('refuses a letter that is not ready, saying why', async () => {
    state.draft = readyDraft({ recipientName: null });
    const result = await publishLetterAction(LETTER, { notifyOnOpen: true });
    expect(result).toMatchObject({ ok: false, code: 'notReady' });
    expect(state.admin.queries).toHaveLength(0);
  });

  it('is unavailable without the link encryption key, and never half-seals', async () => {
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', '');
    expect(await publishLetterAction(LETTER, { notifyOnOpen: true })).toEqual({
      ok: false,
      code: 'unavailable',
    });
    expect(state.admin.queries).toHaveLength(0);
  });

  it('takes a letter credit, preferring the free first letter, and returns it if sealing fails', async () => {
    state.entitlements = entitlements({
      source: 'credit',
      plan: 'single',
      label: 'single',
      unusedCredits: 2,
    });
    state.admin.respond(
      'letter_credits:select',
      ok([
        { id: 'paid', source: 'single_purchase' },
        { id: 'free', source: 'free_first' },
      ]),
    );
    state.admin.respond('letter_credits:update', ok({ id: 'free' }));
    state.admin.respond('letters:update', ok(null)); // someone else sealed or opened it first

    expect(await publishLetterAction(LETTER, { notifyOnOpen: false })).toEqual({
      ok: false,
      code: 'conflict',
    });
    const [take, giveBack] = state.admin.find('letter_credits', 'update');
    expect(take!.filters).toEqual([
      ['eq', 'id', 'free'],
      ['is', 'consumed_at', null],
    ]);
    expect(giveBack!.payload).toEqual({ consumed_at: null, letter_id: null });
    expect(notify.notifyOwner).not.toHaveBeenCalled();
  });

  it('emails the recipient now, or leaves it for the reveal time', async () => {
    state.draft = readyDraft({ deliveryChannel: 'email', recipientEmail: 'leyla@example.com' });
    state.admin.respond('letters:update', ok({ id: LETTER }));
    expect(await publishLetterAction(LETTER, { notifyOnOpen: true })).toEqual({
      ok: true,
      delivery: 'emailNow',
    });
    expect(delivery.deliverLetterEmail).toHaveBeenCalledWith(
      state.admin.client,
      expect.objectContaining({ recipientEmail: 'leyla@example.com', letterId: LETTER }),
    );

    delivery.deliverLetterEmail.mockClear();
    state.draft = readyDraft({
      deliveryChannel: 'email',
      recipientEmail: 'leyla@example.com',
      schedule: { date: '2099-01-01', time: '08:00', timeZone: 'Asia/Tashkent' },
    });
    state.admin.respond('letters:update', ok({ id: LETTER }));
    expect(await publishLetterAction(LETTER, { notifyOnOpen: true })).toEqual({
      ok: true,
      delivery: 'emailLater',
    });
    expect(delivery.deliverLetterEmail).not.toHaveBeenCalled();
  });

  it('does nothing more for a letter that is already sealed', async () => {
    state.draft = readyDraft({ status: 'published' });
    expect(await publishLetterAction(LETTER, { notifyOnOpen: true })).toEqual({
      ok: true,
      delivery: 'link',
    });
    expect(state.admin.queries).toHaveLength(0);
  });
});
