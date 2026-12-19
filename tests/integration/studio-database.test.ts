// @vitest-environment node
/**
 * The Phase 4 migration (studio): surprises, link expiry choices, delivery
 * bookkeeping and the "frozen once opened" rule — on real Postgres (PGlite).
 */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, createTestDatabase, createUser, query, service, user } from '../support/database';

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

/** Simulates the recipient's first opening (server code). */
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

beforeAll(async () => {
  db = await createTestDatabase();
  alice = await createUser(db, { display_name: 'Amir' });
  bob = await createUser(db, { display_name: 'Bobur' });
}, 60_000);

describe('surprises', () => {
  it('belong to the letter’s owner, who can add, change and remove one', async () => {
    const letter = await createDraft(alice);
    const [row] = await query<{ id: string; reveal: string; confirm_first: boolean }>(
      db,
      user(alice),
      `insert into public.letter_surprises (letter_id, kind, content)
       values ($1, 'inner_envelope', 'Yostig‘ing ostiga qara.') returning id, reveal, confirm_first`,
      [letter],
    );
    expect(row).toMatchObject({ reveal: 'after_letter', confirm_first: true });

    await query(
      db,
      user(alice),
      `update public.letter_surprises set kind = 'gift_code' where id = $1`,
      [row!.id],
    );
    const after = await query(
      db,
      user(alice),
      'select kind from public.letter_surprises where id = $1',
      [row!.id],
    );
    expect(after).toEqual([{ kind: 'gift_code' }]);

    await query(db, user(alice), 'delete from public.letter_surprises where id = $1', [row!.id]);
    expect(
      await query(db, service, 'select 1 from public.letter_surprises where id = $1', [row!.id]),
    ).toEqual([]);
  });

  it('are invisible to other users and cannot be added to their letters', async () => {
    const letter = await createDraft(alice);
    await query(
      db,
      user(alice),
      `insert into public.letter_surprises (letter_id, kind) values ($1, 'scratch')`,
      [letter],
    );

    expect(
      await query(db, user(bob), 'select * from public.letter_surprises where letter_id = $1', [
        letter,
      ]),
    ).toEqual([]);
    await expect(
      query(
        db,
        user(bob),
        `insert into public.letter_surprises (letter_id, kind) values ($1, 'scratch')`,
        [letter],
      ),
    ).rejects.toThrow();
    await query(
      db,
      user(bob),
      `update public.letter_surprises set content = 'x' where letter_id = $1`,
      [letter],
    );
    const [kept] = await query<{ content: string }>(
      db,
      service,
      'select content from public.letter_surprises where letter_id = $1',
      [letter],
    );
    expect(kept!.content).toBe('');
    await expect(query(db, anon, 'select * from public.letter_surprises')).rejects.toThrow(
      /permission denied/,
    );
  });

  it('allow one per letter and at most 140 characters', async () => {
    const letter = await createDraft(alice);
    await query(
      db,
      user(alice),
      `insert into public.letter_surprises (letter_id, kind) values ($1, 'countdown')`,
      [letter],
    );
    await expect(
      query(
        db,
        user(alice),
        `insert into public.letter_surprises (letter_id, kind) values ($1, 'scratch')`,
        [letter],
      ),
    ).rejects.toThrow(/unique|duplicate/);
    await expect(
      query(
        db,
        user(alice),
        `update public.letter_surprises set content = $2 where letter_id = $1`,
        [letter, 'x'.repeat(141)],
      ),
    ).rejects.toThrow(/check/);
  });
});

describe('link expiry', () => {
  it('accepts exactly the three choices S07 offers', async () => {
    const letter = await createDraft(alice);
    for (const policy of ['never', 'after_first_open', 'after_30_days']) {
      await query(db, user(alice), 'update public.letters set expiry_policy = $2 where id = $1', [
        letter,
        policy,
      ]);
    }
    await expect(
      query(
        db,
        user(alice),
        `update public.letters set expiry_policy = 'after_first_open_30d' where id = $1`,
        [letter],
      ),
    ).rejects.toThrow(/check/);
  });
});

describe('email delivery bookkeeping', () => {
  it('is visible to the owner but written only by the server', async () => {
    const letter = await createDraft(alice);
    const [row] = await query(
      db,
      user(alice),
      'select delivered_at from public.letters where id = $1',
      [letter],
    );
    expect(row).toEqual({ delivered_at: null });
    await expect(
      query(db, user(alice), 'update public.letters set delivered_at = now() where id = $1', [
        letter,
      ]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      query(db, user(alice), 'update public.letters set delivery_attempts = 3 where id = $1', [
        letter,
      ]),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('a letter its recipient has opened', () => {
  it('can no longer be edited by its owner, but can still be archived', async () => {
    const letter = await createDraft(alice);
    await markOpened(letter);

    await expect(
      query(db, user(alice), `update public.letters set title = 'changed' where id = $1`, [letter]),
    ).rejects.toThrow(/opened/);
    await expect(
      query(
        db,
        user(alice),
        `update public.letters set scheduled_at = now() + interval '1 day' where id = $1`,
        [letter],
      ),
    ).rejects.toThrow(/opened/);

    await query(
      db,
      user(alice),
      'update public.letters set archived_at = now(), notify_on_open = false where id = $1',
      [letter],
    );
    const [row] = await query<{ archived: boolean }>(
      db,
      user(alice),
      'select archived_at is not null as archived from public.letters where id = $1',
      [letter],
    );
    expect(row!.archived).toBe(true);
  });

  it('keeps its pages and surprise as they were', async () => {
    const letter = await createDraft(alice);
    await query(
      db,
      user(alice),
      `insert into public.letter_chapters (letter_id, sort_order) values ($1, 0)`,
      [letter],
    );
    await query(
      db,
      user(alice),
      `insert into public.letter_surprises (letter_id, kind) values ($1, 'scratch')`,
      [letter],
    );
    await markOpened(letter);

    await expect(
      query(db, user(alice), `update public.letter_chapters set title = 'x' where letter_id = $1`, [
        letter,
      ]),
    ).rejects.toThrow(/opened/);
    await expect(
      query(
        db,
        user(alice),
        `insert into public.letter_chapters (letter_id, sort_order) values ($1, 1)`,
        [letter],
      ),
    ).rejects.toThrow(/opened/);
    await expect(
      query(db, user(alice), `delete from public.letter_surprises where letter_id = $1`, [letter]),
    ).rejects.toThrow(/opened/);
  });

  it('can still be changed by server code and deleted by its owner', async () => {
    const letter = await createDraft(alice);
    await query(
      db,
      user(alice),
      `insert into public.letter_chapters (letter_id, sort_order) values ($1, 0)`,
      [letter],
    );
    await markOpened(letter);

    await query(
      db,
      service,
      `update public.letters set status = 'revoked', revoked_at = now(), public_token_hash = null, token_ciphertext = null where id = $1`,
      [letter],
    );
    await query(db, user(alice), 'delete from public.letters where id = $1', [letter]);
    expect(
      await query(db, service, 'select 1 from public.letter_chapters where letter_id = $1', [
        letter,
      ]),
    ).toEqual([]);
  });

  it('does not affect letters that are still unopened', async () => {
    const letter = await createDraft(alice);
    await query(db, user(alice), `update public.letters set title = 'still mine' where id = $1`, [
      letter,
    ]);
    await query(
      db,
      user(alice),
      `insert into public.letter_chapters (letter_id, sort_order) values ($1, 0)`,
      [letter],
    );
  });
});

describe('the new trigger functions', () => {
  it('cannot be called through the API', async () => {
    const { rows } = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like '%frozen%'
         and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`,
    );
    expect(rows).toEqual([]);
  });
});
