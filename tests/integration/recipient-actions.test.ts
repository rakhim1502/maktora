// @vitest-environment node
/**
 * The recipient's side of a letter: the page's loader and the Server Actions
 * behind /letter/[token], against a recording stand-in for Supabase. Each
 * test checks what an action re-checks (the link, the lock, the sender's
 * settings), what it writes and what it answers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateToken, hashTokenForQuery } from '@/lib/security/tokens';
import { err, fakeSupabase, ok, type FakeSupabase } from '../support/fake-supabase';

const OWNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LETTER = '22222222-2222-4222-8222-222222222222';
const VIEW = '44444444-4444-4444-8444-444444444444';
const SECRET = 'unlock-cookie-secret-for-tests-0123456789';
const HOUR = 3_600_000;

const state = {
  admin: null as unknown as FakeSupabase,
  user: null as { id: string } | null,
  rateLimited: false,
  jar: new Map<string, string>(),
};

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.admin.client }));
vi.mock('@/lib/auth/session', () => ({ getCurrentUser: async () => state.user }));
vi.mock('@/features/security/server/rate-limit', () => ({
  RATE_LIMITS: new Proxy({}, { get: (_t, name) => ({ name }) }),
  checkRateLimit: async () => !state.rateLimited,
  clientIp: async () => '203.0.113.9',
}));
vi.mock('@/features/letters/server/queries', () => ({ MEDIA_BUCKET: 'letter-media' }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      state.jar.has(name) ? { name, value: state.jar.get(name)! } : undefined,
    set: (name: string, value: string) => void state.jar.set(name, value),
    delete: (name: string) => void state.jar.delete(name),
  }),
}));
const mail = vi.hoisted(() => ({
  sendEmail: vi.fn(async () => ({ ok: true as const, id: 'm1' })),
}));
vi.mock('@/features/notifications/server/send-email', () => mail);

const { loadRecipientView } = await import('@/features/recipient/server/load');
const {
  unlockLetterAction,
  openLetterAction,
  recordEventAction,
  sendReactionAction,
  recipientMediaAction,
} = await import('@/features/recipient/server/actions');
const { hashLockAnswer, hashLockPassword } = await import('@/features/letters/server/secrets');

const TOKEN = generateToken();

function letterRow(fields: Record<string, unknown> = {}) {
  return {
    id: LETTER,
    owner_id: OWNER,
    status: 'published',
    recipient_name: 'Leyla',
    sender_display_name: null,
    signature: 'Doim seniki, Amir',
    font_style: 'serif',
    theme_overrides: {},
    lock_type: 'none',
    password_hash: null,
    lock_question: null,
    lock_hint: null,
    scheduled_at: null,
    reveal_timezone: null,
    expires_at: null,
    expiry_policy: 'never',
    published_at: '2026-12-15T09:00:00Z',
    first_opened_at: null,
    notify_on_open: true,
    templates: { slug: 'oq-ahd' },
    ...fields,
  };
}

const profile = (fields: Record<string, unknown> = {}) =>
  ok({
    display_name: 'Amir',
    timezone: 'Asia/Tashkent',
    locale: 'uz',
    analytics_level: 'full',
    notify_on_reaction: true,
    ...fields,
  });

/** The letter the link finds, and its sender's profile (asked for as often as needed). */
function serve(fields: Record<string, unknown> = {}, profileFields: Record<string, unknown> = {}) {
  for (let i = 0; i < 4; i++) {
    state.admin.respond('letters:select', ok(letterRow(fields)));
    state.admin.respond('profiles:select', profile(profileFields));
  }
}

/** An open letter's pages and media lists (empty unless queued before). */
function serveContent() {
  state.admin.respond('letter_chapters:select', ok([]));
  state.admin.respond('letter_media:select', ok([]));
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
  vi.stubEnv('UNLOCK_COOKIE_SECRET', SECRET);
  state.admin = fakeSupabase();
  state.admin.users.set(OWNER, { id: OWNER, email: 'amir@example.com' });
  state.user = null;
  state.rateLimited = false;
  state.jar = new Map();
  mail.sendEmail.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

// ── The page ─────────────────────────────────────────────────────────────────

describe('what the link shows', () => {
  it('a malformed token never reaches the database', async () => {
    expect(await loadRecipientView('not-a-token')).toEqual({ state: 'notFound' });
    expect(state.admin.queries).toHaveLength(0);
  });

  it('looks the letter up by the token’s hash, never the token itself', async () => {
    await loadRecipientView(TOKEN);
    const [lookup] = state.admin.find('letters', 'select');
    expect(lookup!.filters).toContainEqual(['eq', 'public_token_hash', hashTokenForQuery(TOKEN)]);
    expect(JSON.stringify(state.admin.queries)).not.toContain(TOKEN);
  });

  it('a link that was closed says so, by its hash alone', async () => {
    state.admin.respond('retired_links:select', ok({ retired_at: '2026-12-19T10:00:00Z' }));
    expect(await loadRecipientView(TOKEN)).toEqual({ state: 'revoked' });
    const [lookup] = state.admin.find('retired_links', 'select');
    expect(lookup!.filters).toContainEqual(['eq', 'token_hash', hashTokenForQuery(TOKEN)]);
    expect(JSON.stringify(state.admin.queries)).not.toContain(TOKEN);

    // If that lookup fails, the reader sees the ordinary not-found page.
    state.admin = fakeSupabase();
    state.admin.respond('retired_links:select', err('42P01'));
    expect(await loadRecipientView(TOKEN)).toEqual({ state: 'notFound' });
  });

  it('an unknown link, a draft, a revoked and an expired letter show no content at all', async () => {
    expect(await loadRecipientView(TOKEN)).toEqual({ state: 'notFound' });
    serve({ status: 'draft' });
    expect(await loadRecipientView(TOKEN)).toEqual({ state: 'notFound' });
    state.admin = fakeSupabase();
    serve({ status: 'revoked' });
    expect(await loadRecipientView(TOKEN)).toEqual({ state: 'revoked' });
    state.admin = fakeSupabase();
    serve({ expires_at: new Date(Date.now() - 1000).toISOString() });
    expect(await loadRecipientView(TOKEN)).toEqual({ state: 'expired' });
    expect(state.admin.find('letter_chapters', 'select')).toHaveLength(0);
  });

  it('before its reveal: the envelope and countdown only, in the sender’s clock', async () => {
    const opensAt = new Date(Date.now() + 5 * HOUR).toISOString();
    serve({ scheduled_at: opensAt, reveal_timezone: 'Asia/Samarkand' });
    const view = await loadRecipientView(TOKEN);
    expect(view).toMatchObject({
      state: 'notYet',
      opensAt,
      timeZone: 'Asia/Samarkand',
      cover: { recipientName: 'Leyla', senderName: 'Amir' },
    });
    expect(state.admin.find('letter_chapters', 'select')).toHaveLength(0);
  });

  it('a locked letter shows its question, not its words; the hint waits for three tries', async () => {
    serve({ lock_type: 'question', lock_question: 'Qayerda?', lock_hint: 'Metro' });
    const view = await loadRecipientView(TOKEN);
    expect(view).toEqual({
      state: 'locked',
      cover: expect.objectContaining({ recipientName: 'Leyla' }),
      lock: { type: 'question', question: 'Qayerda?', hint: null, attemptsLeft: 3 },
    });
    expect(state.admin.find('letter_chapters', 'select')).toHaveLength(0);
  });

  it('a locked letter cannot be opened at all without the cookie secret', async () => {
    vi.stubEnv('UNLOCK_COOKIE_SECRET', '');
    serve({ lock_type: 'password', password_hash: 'x' });
    expect(await loadRecipientView(TOKEN)).toEqual({ state: 'unavailable' });
  });

  it('a database failure is "unavailable", not an error page', async () => {
    state.admin.respond('letters:select', err('XX000'));
    expect(await loadRecipientView(TOKEN)).toEqual({ state: 'unavailable' });
  });

  it('an open letter: its pages (empty ones dropped), ready media and the surprise', async () => {
    serve();
    state.admin.respond(
      'letter_chapters:select',
      ok([
        {
          content: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Salom, Leyla' }] }],
          },
          sort_order: 0,
        },
        { content: { type: 'doc', content: [] }, sort_order: 1 },
      ]),
    );
    state.admin.respond(
      'letter_media:select',
      ok([
        {
          id: 'm1',
          media_type: 'photo',
          caption: 'Samarqand',
          transcript: null,
          width: 800,
          height: 1000,
          duration_seconds: null,
          sort_order: 0,
        },
      ]),
    );
    state.admin.respond(
      'letter_surprises:select',
      ok({
        kind: 'inner_envelope',
        content: 'Yostig‘ing ostiga qara.',
        reveal: 'after_photos',
        reveal_at: null,
        countdown_to: null,
        confirm_first: true,
      }),
    );
    const view = await loadRecipientView(TOKEN);
    expect(view.state).toBe('open');
    if (view.state !== 'open') return;
    expect(view.isOwner).toBe(false);
    expect(view.letter.pages).toHaveLength(1);
    expect(view.letter.words).toBe(2);
    expect(view.letter.media).toEqual([
      expect.objectContaining({ id: 'm1', caption: 'Samarqand' }),
    ]);
    expect(view.letter.surprise).toMatchObject({ due: true, content: 'Yostig‘ing ostiga qara.' });
    expect(view.letter.placeId).toBe('tashkent');
    // Only ready media are read.
    expect(state.admin.find('letter_media', 'select')[0]!.filters).toContainEqual([
      'eq',
      'status',
      'ready',
    ]);
  });

  it('a surprise set to a later time stays on the server', async () => {
    serve();
    serveContent();
    const later = new Date(Date.now() + 24 * HOUR).toISOString();
    state.admin.respond(
      'letter_surprises:select',
      ok({
        kind: 'hidden_page',
        content: 'Sir',
        reveal: 'at_time',
        reveal_at: later,
        countdown_to: null,
        confirm_first: false,
      }),
    );
    const view = await loadRecipientView(TOKEN);
    if (view.state !== 'open') throw new Error(view.state);
    expect(view.letter.surprise).toMatchObject({ due: false, revealAt: later });
    expect(JSON.stringify(view)).not.toContain('Sir');
  });
});

// ── Unlocking ────────────────────────────────────────────────────────────────

describe('unlocking', () => {
  it('a right answer sets an unlock cookie; the page then opens', async () => {
    const hash = await hashLockAnswer('metro');
    serve({ lock_type: 'question', lock_question: 'Qayerda?' });
    state.admin.respond('letter_lock_answers:select', ok([{ answer_hash: hash }]));

    expect(await unlockLetterAction(TOKEN, '  Metro ')).toEqual({ ok: true });
    expect([...state.jar.keys()]).toEqual([expect.stringMatching(/^mk_u_/)]);

    state.admin = fakeSupabase();
    serve({ lock_type: 'question', lock_question: 'Qayerda?' });
    serveContent();
    expect((await loadRecipientView(TOKEN)).state).toBe('open');
  }, 20_000);

  it('a wrong password counts down, and never sets an unlock', async () => {
    const hash = await hashLockPassword('to‘g‘ri-parol');
    serve({ lock_type: 'password', password_hash: hash });
    const first = await unlockLetterAction(TOKEN, 'xato');
    expect(first).toEqual({ ok: false, code: 'wrong', attemptsLeft: 2, hint: null });
    expect([...state.jar.keys()]).toEqual([expect.stringMatching(/^mk_t_/)]);
  }, 20_000);

  it('after three wrong answers the sender’s hint appears', async () => {
    const hash = await hashLockAnswer('metro');
    for (let i = 0; i < 3; i++) {
      serve({ lock_type: 'question', lock_question: 'Qayerda?', lock_hint: 'Yer ostida' });
      state.admin.respond('letter_lock_answers:select', ok([{ answer_hash: hash }]));
    }
    await unlockLetterAction(TOKEN, 'park');
    await unlockLetterAction(TOKEN, 'kafe');
    expect(await unlockLetterAction(TOKEN, 'bozor')).toEqual({
      ok: false,
      code: 'wrong',
      attemptsLeft: 0,
      hint: 'Yer ostida',
    });
  }, 30_000);

  it('an unlock cookie from before the lock changed no longer opens it', async () => {
    const hash = await hashLockAnswer('metro');
    serve({ lock_type: 'question', lock_question: 'Qayerda?' });
    state.admin.respond('letter_lock_answers:select', ok([{ answer_hash: hash }]));
    await unlockLetterAction(TOKEN, 'metro');

    state.admin = fakeSupabase();
    serve({ lock_type: 'question', lock_question: 'Qachon?' });
    expect((await loadRecipientView(TOKEN)).state).toBe('locked');
  }, 20_000);

  it('too many tries are refused before any answer is checked', async () => {
    serve({ lock_type: 'password', password_hash: 'x' });
    state.rateLimited = true;
    expect(await unlockLetterAction(TOKEN, 'parol')).toEqual({ ok: false, code: 'rateLimited' });
    expect(state.jar.size).toBe(0);
  });

  it('an empty or overlong attempt is invalid; a revoked letter cannot be unlocked', async () => {
    expect(await unlockLetterAction(TOKEN, '   ')).toEqual({ ok: false, code: 'invalid' });
    expect(await unlockLetterAction(TOKEN, 'x'.repeat(500))).toEqual({
      ok: false,
      code: 'invalid',
    });
    serve({ status: 'revoked', lock_type: 'password', password_hash: 'x' });
    expect(await unlockLetterAction(TOKEN, 'parol')).toEqual({ ok: false, code: 'gone' });
  });
});

// ── Opening ──────────────────────────────────────────────────────────────────

describe('opening', () => {
  it('the first opening is recorded once, starts the 24-hour expiry and tells the sender', async () => {
    serve({ expiry_policy: 'after_first_open' });
    state.admin.respond('letters:update', ok({ id: LETTER }));
    state.admin.respond('letter_views:insert', ok({ id: VIEW }));

    const before = Date.now();
    expect(await openLetterAction(TOKEN)).toEqual({ ok: true, viewId: VIEW });

    const [update] = state.admin.find('letters', 'update');
    expect(update!.filters).toContainEqual(['is', 'first_opened_at', null]);
    const payload = update!.payload as { first_opened_at: string; expires_at: string };
    const grace =
      new Date(payload.expires_at).getTime() - new Date(payload.first_opened_at).getTime();
    expect(grace).toBe(24 * HOUR);
    expect(new Date(payload.first_opened_at).getTime()).toBeGreaterThanOrEqual(before);
    expect(mail.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'amir@example.com', kind: 'letter.opened' }),
    );
    // The view keeps only the time of opening.
    expect(state.admin.find('letter_views', 'insert')[0]!.payload).toEqual({
      letter_id: LETTER,
      opened_at: expect.any(String),
    });
  });

  it('sends no open email when the sender turned it off, or keeps no analytics at all', async () => {
    for (const fields of [{ notify_on_open: false }, { analytics_level: 'off' }]) {
      state.admin = fakeSupabase();
      state.admin.users.set(OWNER, { id: OWNER, email: 'amir@example.com' });
      serve({}, fields);
      state.admin.respond('letters:update', ok({ id: LETTER }));
      state.admin.respond('letter_views:insert', ok({ id: VIEW }));
      await openLetterAction(TOKEN);
      expect(state.admin.find('letters', 'update')).toHaveLength(1);
    }
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });

  it('an earlier expiry is kept when it comes before the grace period ends', async () => {
    const soon = new Date(Date.now() + HOUR).toISOString();
    serve({ expiry_policy: 'after_first_open', expires_at: soon });
    await openLetterAction(TOKEN);
    const payload = state.admin.find('letters', 'update')[0]!.payload as { expires_at: string };
    expect(payload.expires_at).toBe(new Date(soon).toISOString());
  });

  it('a later opening changes nothing about the letter and sends no email', async () => {
    serve({ first_opened_at: '2026-12-16T10:00:00Z' });
    state.admin.respond('letter_views:insert', ok({ id: VIEW }));
    await openLetterAction(TOKEN);
    expect(state.admin.find('letters', 'update')).toHaveLength(0);
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });

  it('when two openings race, only the one that claimed it emails', async () => {
    serve({ notify_on_open: true });
    state.admin.respond('letters:update', ok(null));
    await openLetterAction(TOKEN);
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });

  it('with analytics off, the opening is noted on the letter but no visit is kept', async () => {
    serve({}, { analytics_level: 'off' });
    state.admin.respond('letters:update', ok({ id: LETTER }));
    expect(await openLetterAction(TOKEN)).toEqual({ ok: true, viewId: null });
    expect(state.admin.find('letters', 'update')).toHaveLength(1);
    expect(state.admin.find('letter_views', 'insert')).toHaveLength(0);
  });

  it('the sender’s own visits record nothing', async () => {
    state.user = { id: OWNER };
    serve();
    expect(await openLetterAction(TOKEN)).toEqual({ ok: true, viewId: null });
    expect(state.admin.find('letters', 'update')).toHaveLength(0);
    expect(state.admin.find('letter_views', 'insert')).toHaveLength(0);
  });

  it('a locked letter cannot be "opened" without its unlock cookie', async () => {
    serve({ lock_type: 'password', password_hash: 'x' });
    expect(await openLetterAction(TOKEN)).toEqual({ ok: false, code: 'gone' });
    expect(state.admin.find('letters', 'update')).toHaveLength(0);
  });
});

// ── Events ───────────────────────────────────────────────────────────────────

describe('events inside the letter', () => {
  it('are kept with full analytics, for a view of this letter', async () => {
    serve();
    state.admin.respond('letter_views:select', ok({ id: VIEW }));
    expect(
      await recordEventAction(TOKEN, { viewId: VIEW, type: 'photo_viewed', value: { index: 2 } }),
    ).toEqual({ ok: true });
    expect(state.admin.find('letter_events', 'insert')[0]!.payload).toEqual({
      letter_id: LETTER,
      view_id: VIEW,
      type: 'photo_viewed',
      value: { index: 2 },
    });
    expect(state.admin.find('letter_views', 'select')[0]!.filters).toContainEqual([
      'eq',
      'letter_id',
      LETTER,
    ]);
  });

  it('keep time spent per moment, capped, and nothing malformed', async () => {
    serve();
    state.admin.respond('letter_views:select', ok({ id: VIEW }), ok({ id: VIEW }));
    expect(
      await recordEventAction(TOKEN, {
        viewId: VIEW,
        type: 'stage_time',
        value: { stage: 'gallery', seconds: 42 },
      }),
    ).toEqual({ ok: true });
    expect(state.admin.find('letter_events', 'insert')[0]!.payload).toMatchObject({
      type: 'stage_time',
      value: { stage: 'gallery', seconds: 42 },
    });
    for (const value of [
      { stage: 'elsewhere', seconds: 5 },
      { stage: 'message', seconds: -1 },
      { stage: 'message' },
      { index: 1 },
    ]) {
      expect(
        await recordEventAction(TOKEN, { viewId: VIEW, type: 'stage_time', value } as never),
      ).toEqual({ ok: false });
    }
    expect(state.admin.find('letter_events', 'insert')).toHaveLength(1);
  });

  it('are not kept when the sender keeps only basic analytics', async () => {
    serve({}, { analytics_level: 'basic' });
    expect(await recordEventAction(TOKEN, { viewId: VIEW, type: 'seal_broken' })).toEqual({
      ok: true,
    });
    expect(state.admin.find('letter_events', 'insert')).toHaveLength(0);
  });

  it('refuse a view of another letter, an unknown type and extra fields', async () => {
    serve();
    expect(await recordEventAction(TOKEN, { viewId: VIEW, type: 'seal_broken' })).toEqual({
      ok: false,
    });
    expect(
      await recordEventAction(TOKEN, { viewId: VIEW, type: 'stolen' as 'seal_broken' }),
    ).toEqual({ ok: false });
    expect(
      await recordEventAction(TOKEN, {
        viewId: VIEW,
        type: 'photo_viewed',
        value: { index: 1, ip: '1.2.3.4' } as { index: number },
      }),
    ).toEqual({ ok: false });
    expect(state.admin.find('letter_events', 'insert')).toHaveLength(0);
  });
});

// ── Reactions ────────────────────────────────────────────────────────────────

describe('replying', () => {
  it('keeps the reaction and the trimmed message, and tells the sender which reaction only', async () => {
    serve();
    expect(
      await sendReactionAction(TOKEN, { reaction: 'tearful', message: '  Rahmat!  ' }),
    ).toEqual({ ok: true });
    expect(state.admin.find('letter_reactions', 'insert')[0]!.payload).toEqual({
      letter_id: LETTER,
      reaction_type: 'tearful',
      message: 'Rahmat!',
    });
    const [[email]] = mail.sendEmail.mock.calls as unknown as [[{ text: string; kind: string }]];
    expect(email.kind).toBe('letter.reaction');
    expect(email.text).not.toContain('Rahmat!');
  });

  it('an empty message is stored as none; no email when the sender turned them off', async () => {
    serve({}, { notify_on_reaction: false });
    await sendReactionAction(TOKEN, { reaction: 'smiling', message: '   ' });
    expect(state.admin.find('letter_reactions', 'insert')[0]!.payload).toMatchObject({
      message: null,
    });
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });

  it('the sender cannot reply to their own letter', async () => {
    state.user = { id: OWNER };
    serve();
    expect(await sendReactionAction(TOKEN, { reaction: 'smiling', message: '' })).toEqual({
      ok: false,
      code: 'owner',
    });
    expect(state.admin.find('letter_reactions', 'insert')).toHaveLength(0);
  });

  it('refuses an unknown reaction, a revoked letter and too many replies', async () => {
    expect(
      await sendReactionAction(TOKEN, { reaction: 'angry' as 'smiling', message: '' }),
    ).toEqual({ ok: false, code: 'invalid' });
    serve({ status: 'revoked' });
    expect(await sendReactionAction(TOKEN, { reaction: 'smiling', message: '' })).toEqual({
      ok: false,
      code: 'gone',
    });
    state.admin = fakeSupabase();
    serve();
    state.rateLimited = true;
    expect(await sendReactionAction(TOKEN, { reaction: 'smiling', message: '' })).toEqual({
      ok: false,
      code: 'rateLimited',
    });
  });
});

// ── Media ────────────────────────────────────────────────────────────────────

describe('media links', () => {
  it('are short-lived signed links to the letter’s ready files, by id', async () => {
    serve();
    state.admin.respond(
      'letter_media:select',
      ok([{ id: 'm1', storage_path: `${OWNER}/${LETTER}/m1.jpg` }]),
    );
    expect(await recipientMediaAction(TOKEN)).toEqual({
      ok: true,
      urls: { m1: `https://storage.test/object/${OWNER}/${LETTER}/m1.jpg?token=s` },
    });
    expect(state.admin.bucket.createSignedUrls).toHaveBeenCalledWith(
      [`${OWNER}/${LETTER}/m1.jpg`],
      1800,
    );
  });

  it('are refused for a letter that is not open', async () => {
    serve({ scheduled_at: new Date(Date.now() + HOUR).toISOString() });
    expect(await recipientMediaAction(TOKEN)).toEqual({ ok: false, code: 'gone' });
    expect(state.admin.bucket.createSignedUrls).not.toHaveBeenCalled();
  });
});
