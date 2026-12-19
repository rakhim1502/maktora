// @vitest-environment node
/**
 * The Phase 6 migration (dashboard): reveal reminders, time-per-moment events,
 * two-step sign-in enforced by the database, and what owners may do to their
 * letters from the dashboard — on real Postgres (PGlite).
 */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, createUser, query, service, user } from '../support/database';

let db: PGlite;
let alice: string;
let bob: string;

async function createDraft(owner: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    db,
    user(owner),
    'insert into public.letters (owner_id, title) values ($1, $2) returning id',
    [owner, 'Leylaga'],
  );
  return row!.id;
}

async function addPage(owner: string, letterId: string) {
  await query(
    db,
    user(owner),
    `insert into public.letter_chapters (letter_id, content, sort_order)
     values ($1, '{"type":"doc","content":[]}', 0)`,
    [letterId],
  );
}

async function markOpened(letterId: string) {
  await query(
    db,
    service,
    `update public.letters set status = 'published', public_token_hash = $2,
       token_ciphertext = 'v1.x.y', published_at = now(), first_opened_at = now()
     where id = $1`,
    [letterId, crypto.getRandomValues(new Uint8Array(32))],
  );
}

async function enrolFactor(userId: string, status: 'verified' | 'unverified') {
  await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, $2)`, [
    userId,
    status,
  ]);
}

beforeAll(async () => {
  db = await createTestDatabase();
  alice = await createUser(db, { display_name: 'Amir' });
  bob = await createUser(db, { display_name: 'Bobur' });
}, 60_000);

describe('reveal reminders', () => {
  it('are off by default and the owner can turn them on', async () => {
    const [before] = await query<{ notify_before_reveal: boolean }>(
      db,
      user(alice),
      'select notify_before_reveal from public.profiles where id = $1',
      [alice],
    );
    expect(before!.notify_before_reveal).toBe(false);
    await query(db, user(alice), 'update public.profiles set notify_before_reveal = true', []);
    const [after] = await query<{ notify_before_reveal: boolean }>(
      db,
      user(alice),
      'select notify_before_reveal from public.profiles where id = $1',
      [alice],
    );
    expect(after!.notify_before_reveal).toBe(true);
  });

  it('are recorded by the server only', async () => {
    const letter = await createDraft(alice);
    const [row] = await query<{ reminder_sent_at: string | null }>(
      db,
      user(alice),
      'select reminder_sent_at from public.letters where id = $1',
      [letter],
    );
    expect(row!.reminder_sent_at).toBeNull();
    await expect(
      query(db, user(alice), 'update public.letters set reminder_sent_at = now() where id = $1', [
        letter,
      ]),
    ).rejects.toThrow(/permission denied/u);
  });
});

describe('time per moment', () => {
  it('is a recipient event the server can store and the owner can read', async () => {
    const letter = await createDraft(alice);
    await markOpened(letter);
    await query(
      db,
      service,
      `insert into public.letter_events (letter_id, type, value)
       values ($1, 'stage_time', '{"stage":"message","seconds":95}')`,
      [letter],
    );
    const rows = await query<{ type: string }>(
      db,
      user(alice),
      'select type from public.letter_events where letter_id = $1',
      [letter],
    );
    expect(rows.map((r) => r.type)).toEqual(['stage_time']);
    const other = await query(
      db,
      user(bob),
      'select type from public.letter_events where letter_id = $1',
      [letter],
    );
    expect(other).toEqual([]);
  });
});

describe('dashboard actions on an opened letter', () => {
  it('the owner may still put it away and bring it back', async () => {
    const letter = await createDraft(alice);
    await markOpened(letter);
    await query(db, user(alice), 'update public.letters set archived_at = now() where id = $1', [
      letter,
    ]);
    await query(db, user(alice), 'update public.letters set archived_at = null where id = $1', [
      letter,
    ]);
    const [row] = await query<{ archived_at: string | null }>(
      db,
      user(alice),
      'select archived_at from public.letters where id = $1',
      [letter],
    );
    expect(row!.archived_at).toBeNull();
  });

  it('the owner may delete it, pages and all', async () => {
    const letter = await createDraft(alice);
    await addPage(alice, letter);
    await markOpened(letter);
    await query(db, user(alice), 'delete from public.letters where id = $1', [letter]);
    const left = await query(
      db,
      service,
      'select id from public.letter_chapters where letter_id = $1',
      [letter],
    );
    expect(left).toEqual([]);
  });

  it('nobody else can delete or put it away', async () => {
    const letter = await createDraft(alice);
    await query(db, user(bob), 'delete from public.letters where id = $1', [letter]);
    await query(db, user(bob), 'update public.letters set archived_at = now() where id = $1', [
      letter,
    ]);
    const [row] = await query<{ archived_at: string | null }>(
      db,
      service,
      'select archived_at from public.letters where id = $1',
      [letter],
    );
    expect(row).toEqual({ archived_at: null });
  });

  it('the owner cannot revoke or re-link it themselves (server only)', async () => {
    const letter = await createDraft(alice);
    await expect(
      query(
        db,
        user(alice),
        `update public.letters set status = 'revoked', revoked_at = now() where id = $1`,
        [letter],
      ),
    ).rejects.toThrow(/permission denied/u);
  });
});

describe('two-step sign-in', () => {
  it('an account without a verified factor works from a password-only session', async () => {
    const carol = await createUser(db);
    await enrolFactor(carol, 'unverified');
    const letter = await createDraft(carol);
    const rows = await query(db, user(carol), 'select id from public.letters where id = $1', [
      letter,
    ]);
    expect(rows).toHaveLength(1);
  });

  it('an account with a verified factor is closed to a password-only session', async () => {
    const dana = await createUser(db);
    const letter = await createDraft(dana);
    await enrolFactor(dana, 'verified');

    expect(await query(db, user(dana), 'select id from public.letters', [])).toEqual([]);
    expect(await query(db, user(dana), 'select id from public.profiles', [])).toEqual([]);
    await query(db, user(dana), 'update public.profiles set display_name = $1', ['X']);
    await query(db, user(dana), 'delete from public.letters where id = $1', [letter]);
    await expect(
      query(db, user(dana), 'insert into public.letters (owner_id) values ($1)', [dana]),
    ).rejects.toThrow(/row-level security/u);

    const [still] = await query<{ id: string }>(
      db,
      service,
      'select id from public.letters where id = $1',
      [letter],
    );
    expect(still?.id).toBe(letter);
  });

  it('…and open again once the session passed the second step', async () => {
    const erkin = await createUser(db);
    const letter = await createDraft(erkin);
    await enrolFactor(erkin, 'verified');
    const rows = await query(db, user(erkin, 'aal2'), 'select id from public.letters', []);
    expect(rows).toEqual([{ id: letter }]);
    const profile = await query(db, user(erkin, 'aal2'), 'select id from public.profiles', []);
    expect(profile).toHaveLength(1);
  });

  it('API roles cannot read the factors table', async () => {
    await expect(query(db, user(alice), 'select id from auth.mfa_factors', [])).rejects.toThrow(
      /permission denied/u,
    );
  });
});
