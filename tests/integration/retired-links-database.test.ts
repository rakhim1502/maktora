// @vitest-environment node
/**
 * Retired links (Phase 7): every way a working link can close leaves its hash
 * behind, so the recipient page can say "this letter no longer exists" instead
 * of "we could not find it". Only the hash is kept, and only the server reads it.
 */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, createTestDatabase, createUser, query, service, user } from '../support/database';

let db: PGlite;
let alice: string;

const randomHash = () => crypto.getRandomValues(new Uint8Array(32));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

async function publishedLetter(owner: string, hash: Uint8Array): Promise<string> {
  const [row] = await query<{ id: string }>(
    db,
    service,
    `insert into public.letters (owner_id, title, status, public_token_hash, token_ciphertext, published_at)
     values ($1, 'Leylaga', 'published', $2, 'v1.x.y', now()) returning id`,
    [owner, hash],
  );
  return row!.id;
}

async function isRetired(hash: Uint8Array): Promise<boolean> {
  const rows = await query(
    db,
    service,
    'select 1 from public.retired_links where token_hash = $1',
    [hash],
  );
  return rows.length === 1;
}

beforeAll(async () => {
  db = await createTestDatabase();
  alice = await createUser(db, { display_name: 'Amir' });
}, 60_000);

describe('retired links', () => {
  it('publishing a letter retires nothing', async () => {
    const hash = randomHash();
    await publishedLetter(alice, hash);
    expect(await isRetired(hash)).toBe(false);
  });

  it('revoking keeps the old hash', async () => {
    const hash = randomHash();
    const id = await publishedLetter(alice, hash);
    await query(
      db,
      service,
      `update public.letters set status = 'revoked', revoked_at = now(),
         public_token_hash = null, token_ciphertext = null where id = $1`,
      [id],
    );
    expect(await isRetired(hash)).toBe(true);
  });

  it('a new link retires the old one, not the new one', async () => {
    const oldHash = randomHash();
    const newHash = randomHash();
    const id = await publishedLetter(alice, oldHash);
    await query(db, service, 'update public.letters set public_token_hash = $2 where id = $1', [
      id,
      newHash,
    ]);
    expect(await isRetired(oldHash)).toBe(true);
    expect(await isRetired(newHash)).toBe(false);
  });

  it('other edits to a published letter retire nothing', async () => {
    const hash = randomHash();
    const id = await publishedLetter(alice, hash);
    await query(db, service, "update public.letters set title = 'Leylajon' where id = $1", [id]);
    expect(await isRetired(hash)).toBe(false);
  });

  it('deleting a letter, or the whole account, retires its links', async () => {
    const one = randomHash();
    const id = await publishedLetter(alice, one);
    await query(db, service, 'delete from public.letters where id = $1', [id]);
    expect(await isRetired(one)).toBe(true);

    const leaving = await createUser(db, { display_name: 'Bobur' });
    const two = randomHash();
    await publishedLetter(leaving, two);
    await db.query('delete from auth.users where id = $1', [leaving]);
    expect(await isRetired(two)).toBe(true);
  });

  it('keeps nothing but the hash and the time', async () => {
    const [columns] = await query<{ names: string }>(
      db,
      service,
      `select string_agg(column_name, ',' order by column_name) as names
       from information_schema.columns where table_schema = 'public' and table_name = 'retired_links'`,
      [],
    );
    expect(columns!.names).toBe('retired_at,token_hash');
  });

  it('is closed to browsers, signed in or not', async () => {
    const hash = randomHash();
    const id = await publishedLetter(alice, hash);
    await query(db, service, 'delete from public.letters where id = $1', [id]);
    for (const actor of [anon, user(alice)]) {
      await expect(query(db, actor, 'select * from public.retired_links', [])).rejects.toThrow(
        /permission denied/u,
      );
      await expect(
        query(
          db,
          actor,
          `insert into public.retired_links (token_hash) values ('\\x${hex(randomHash())}')`,
          [],
        ),
      ).rejects.toThrow(/permission denied/u);
    }
  });
});
