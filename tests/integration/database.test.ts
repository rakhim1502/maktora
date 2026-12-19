// @vitest-environment node
/**
 * The migrations, applied to real Postgres (PGlite), and the access rules they
 * enforce. "User A cannot read or write user B's rows" is proven here at the
 * database level, independent of any application code.
 */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEMPLATES } from '@/features/templates/catalog';
import uz from '@/i18n/messages/uz.json';
import {
  anon,
  as,
  createTestDatabase,
  createUser,
  query,
  service,
  user,
} from '../support/database';

let db: PGlite;
let alice: string;
let bob: string;

/** A draft owned by `owner`, created the way the app does (as that user). */
async function createDraft(owner: string, title = 'Leylaga'): Promise<string> {
  const [row] = await query<{ id: string }>(
    db,
    user(owner),
    'insert into public.letters (owner_id, title) values ($1, $2) returning id',
    [owner, title],
  );
  return row!.id;
}

/** A SHA-256-sized value: bytes for query parameters, hex for inline SQL. */
const TOKEN_BYTES = new Uint8Array(32).fill(0xab);
const TOKEN_HASH = '\\x' + 'ab'.repeat(32);

beforeAll(async () => {
  db = await createTestDatabase();
  alice = await createUser(db, { display_name: 'Amir', locale: 'en', timezone: 'Europe/Istanbul' });
  bob = await createUser(db, { display_name: 'Bobur' });
}, 60_000);

describe('migrations', () => {
  it('enable Row Level Security on every table in public', async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(13);
    expect(rows.filter((r) => !r.relrowsecurity).map((r) => r.relname)).toEqual([]);
  });

  it('leave anon with access to the template catalogue and nothing else', async () => {
    const { rows } = await db.query<{ table_name: string }>(
      `select distinct table_name from information_schema.role_table_grants
       where grantee = 'anon' and table_schema = 'public'`,
    );
    expect(rows.map((r) => r.table_name)).toEqual(['templates']);
    const columns = await db.query(
      `select 1 from information_schema.column_privileges
       where grantee = 'anon' and table_schema = 'public' and table_name <> 'templates'`,
    );
    expect(columns.rows).toEqual([]);
  });

  it('expose no function in public to anon or authenticated', async () => {
    const { rows } = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and (has_function_privilege('anon', p.oid, 'execute')
           or has_function_privilege('authenticated', p.oid, 'execute'))`,
    );
    expect(rows).toEqual([]);
  });
});

describe('new accounts', () => {
  it('get a profile from the sign-up metadata', async () => {
    const [profile] = await query(db, user(alice), 'select * from public.profiles');
    expect(profile).toMatchObject({
      id: alice,
      display_name: 'Amir',
      locale: 'en',
      timezone: 'Europe/Istanbul',
    });
  });

  it('fall back to safe defaults for missing or invalid metadata', async () => {
    const id = await createUser(db, {
      display_name: '   ',
      locale: 'fr',
      timezone: "Asia/Tashkent'; drop table public.letters; --",
    });
    const { rows } = await db.query('select * from public.profiles where id = $1', [id]);
    expect(rows[0]).toMatchObject({ display_name: null, locale: 'uz', timezone: 'Asia/Tashkent' });
  });

  it('receive exactly one free first letter', async () => {
    const credits = await query(
      db,
      user(alice),
      'select source, consumed_at from public.letter_credits',
    );
    expect(credits).toEqual([{ source: 'free_first', consumed_at: null }]);
    await expect(
      db.query(`insert into public.letter_credits (user_id, source) values ($1, 'free_first')`, [
        alice,
      ]),
    ).rejects.toThrow(/letter_credits_one_free/);
  });
});

describe('profiles', () => {
  it('are visible and editable only by their owner', async () => {
    expect(
      await query(db, user(bob), 'select id from public.profiles where id = $1', [alice]),
    ).toEqual([]);
    const updated = await query(
      db,
      user(bob),
      `update public.profiles set display_name = 'hacked' where id = $1 returning id`,
      [alice],
    );
    expect(updated).toEqual([]);
    await query(
      db,
      user(alice),
      `update public.profiles set signature_style = 'serif' where id = $1`,
      [alice],
    );
  });

  it('cannot be read by anonymous visitors', async () => {
    await expect(query(db, anon, 'select * from public.profiles')).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('templates', () => {
  it('match the catalogue and the Uzbek names exactly', async () => {
    const rows = await query<{
      slug: string;
      name: string;
      tier: string;
      theme_config: Record<string, string>;
      occasions: string[];
      opening_style: string;
      featured: boolean;
      sort_order: number;
    }>(db, anon, 'select * from public.templates order by sort_order');

    expect(rows.map((r) => r.slug)).toEqual(TEMPLATES.map((t) => t.slug));
    rows.forEach((row, index) => {
      const template = TEMPLATES[index]!;
      expect(row).toMatchObject({
        name: uz.templates.items[template.slug].name,
        tier: template.tier,
        theme_config: { ...template.theme },
        occasions: [...template.occasions],
        opening_style: template.opening,
        featured: 'featured' in template && template.featured,
        sort_order: index,
      });
    });
  });

  it('hide inactive templates from the public', async () => {
    await db.query(`update public.templates set is_active = false where slug = 'ilk-qor'`);
    const slugs = (
      await query<{ slug: string }>(db, anon, 'select slug from public.templates')
    ).map((r) => r.slug);
    expect(slugs).not.toContain('ilk-qor');
    await db.query(`update public.templates set is_active = true where slug = 'ilk-qor'`);
  });

  it('cannot be changed through the API', async () => {
    await expect(query(db, user(alice), `update public.templates set name = 'x'`)).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('letters', () => {
  it('are created as drafts by their owner', async () => {
    const id = await createDraft(alice);
    const [row] = await query(
      db,
      user(alice),
      'select status, version from public.letters where id = $1',
      [id],
    );
    expect(row).toEqual({ status: 'draft', version: 1 });
  });

  it('cannot be created for someone else', async () => {
    await expect(
      query(db, user(alice), 'insert into public.letters (owner_id) values ($1)', [bob]),
    ).rejects.toThrow(/row-level security/);
  });

  it('are invisible to other users, who cannot change or delete them', async () => {
    const id = await createDraft(alice);
    expect(await query(db, user(bob), 'select id from public.letters where id = $1', [id])).toEqual(
      [],
    );
    expect(
      await query(
        db,
        user(bob),
        `update public.letters set title = 'x' where id = $1 returning id`,
        [id],
      ),
    ).toEqual([]);
    expect(
      await query(db, user(bob), 'delete from public.letters where id = $1 returning id', [id]),
    ).toEqual([]);
    const [row] = await query(db, service, 'select title from public.letters where id = $1', [id]);
    expect(row).toEqual({ title: 'Leylaga' });
  });

  it('cannot be read at all by anonymous visitors, even by token hash', async () => {
    await expect(
      query(db, anon, 'select id from public.letters where public_token_hash = $1', [TOKEN_BYTES]),
    ).rejects.toThrow(/permission denied/);
  });

  it('never reveal their link or lock secrets to the owner through the API', async () => {
    for (const column of ['public_token_hash', 'token_ciphertext', 'password_hash']) {
      await expect(query(db, user(alice), `select ${column} from public.letters`)).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it('cannot be published, revoked or locked by the owner directly', async () => {
    const id = await createDraft(alice);
    for (const assignment of [
      `status = 'published'`,
      `public_token_hash = '${TOKEN_HASH}'`,
      `published_at = now()`,
      `lock_type = 'password'`,
      `password_hash = 'x'`,
      `owner_id = '${bob}'`,
      `version = 99`,
    ]) {
      await expect(
        query(db, user(alice), `update public.letters set ${assignment} where id = $1`, [id]),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('bump their version on every edit (autosave concurrency)', async () => {
    const id = await createDraft(alice);
    const [row] = await query<{ version: number }>(
      db,
      user(alice),
      `update public.letters set title = 'Yangi' where id = $1 and version = 1 returning version`,
      [id],
    );
    expect(row!.version).toBe(2);
    const stale = await query(
      db,
      user(alice),
      `update public.letters set title = 'Eski' where id = $1 and version = 1 returning version`,
      [id],
    );
    expect(stale).toEqual([]);
  });

  it('enforce the link invariants even for server code', async () => {
    const id = await createDraft(alice);
    await expect(
      query(
        db,
        service,
        `update public.letters set status = 'published', published_at = now() where id = $1`,
        [id],
      ),
    ).rejects.toThrow(/letters_published_has_link/);
    await expect(
      query(db, service, `update public.letters set public_token_hash = $2 where id = $1`, [
        id,
        TOKEN_BYTES,
      ]),
    ).rejects.toThrow(/letters_unpublished_has_no_link/);

    await query(
      db,
      service,
      `update public.letters set status = 'published', published_at = now(),
         public_token_hash = $2, token_ciphertext = 'enc' where id = $1`,
      [id, TOKEN_BYTES],
    );
    await expect(
      query(
        db,
        service,
        `update public.letters set status = 'revoked', revoked_at = now() where id = $1`,
        [id],
      ),
    ).rejects.toThrow(/letters_unpublished_has_no_link/);
    await query(
      db,
      service,
      `update public.letters set status = 'revoked', revoked_at = now(),
         public_token_hash = null, token_ciphertext = null where id = $1`,
      [id],
    );
  });

  it('can be deleted by their owner, taking their pages with them', async () => {
    const id = await createDraft(alice);
    await query(
      db,
      user(alice),
      'insert into public.letter_chapters (letter_id, sort_order) values ($1, 0)',
      [id],
    );
    await query(db, user(alice), 'delete from public.letters where id = $1', [id]);
    const left = await query(
      db,
      service,
      'select 1 from public.letter_chapters where letter_id = $1',
      [id],
    );
    expect(left).toEqual([]);
  });
});

describe('letter pages (chapters)', () => {
  it('can only be added to your own letters', async () => {
    const id = await createDraft(alice);
    await query(
      db,
      user(alice),
      `insert into public.letter_chapters (letter_id, sort_order, content) values ($1, 0, '{"type":"doc","content":[]}')`,
      [id],
    );
    await expect(
      query(
        db,
        user(bob),
        'insert into public.letter_chapters (letter_id, sort_order) values ($1, 1)',
        [id],
      ),
    ).rejects.toThrow(/row-level security/);
    expect(
      await query(db, user(bob), 'select id from public.letter_chapters where letter_id = $1', [
        id,
      ]),
    ).toEqual([]);
  });

  it('can be reordered in one transaction (deferred uniqueness)', async () => {
    const id = await createDraft(alice);
    await as(db, user(alice), async (tx) => {
      await tx.query(
        'insert into public.letter_chapters (letter_id, sort_order, title) values ($1, 0, $2), ($1, 1, $3)',
        [id, 'birinchi', 'ikkinchi'],
      );
      await tx.query(
        `update public.letter_chapters set sort_order = 1 - sort_order where letter_id = $1`,
        [id],
      );
    });
    const rows = await query<{ title: string }>(
      db,
      user(alice),
      'select title from public.letter_chapters where letter_id = $1 order by sort_order',
      [id],
    );
    expect(rows.map((r) => r.title)).toEqual(['ikkinchi', 'birinchi']);
  });
});

describe('secret-question answers', () => {
  it('are reachable only by server code', async () => {
    const id = await createDraft(alice);
    await query(
      db,
      service,
      `insert into public.letter_lock_answers (letter_id, answer_hash) values ($1, 'h')`,
      [id],
    );
    await expect(
      query(db, user(alice), 'select * from public.letter_lock_answers'),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('media', () => {
  it('rows are created by the upload flow, not by the user', async () => {
    const id = await createDraft(alice);
    await expect(
      query(
        db,
        user(alice),
        `insert into public.letter_media (letter_id, owner_id, media_type, storage_path, mime_type, file_size)
         values ($1::uuid, $2::uuid, 'photo', $2::uuid || '/' || $1::uuid || '/a.webp', 'image/webp', 10)`,
        [id, alice],
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('must sit in the owner’s folder and belong to the letter’s owner', async () => {
    const id = await createDraft(alice);
    await expect(
      query(
        db,
        service,
        `insert into public.letter_media (letter_id, owner_id, media_type, storage_path, mime_type, file_size)
         values ($1::uuid, $2::uuid, 'photo', 'elsewhere/a.webp', 'image/webp', 10)`,
        [id, alice],
      ),
    ).rejects.toThrow(/letter_media_path_owner/);
    await expect(
      query(
        db,
        service,
        `insert into public.letter_media (letter_id, owner_id, media_type, storage_path, mime_type, file_size)
         values ($1::uuid, $2::uuid, 'photo', $2::uuid || '/' || $1::uuid || '/a.webp', 'image/webp', 10)`,
        [id, bob],
      ),
    ).rejects.toThrow(/must match the letter owner/);
  });

  it('can be captioned by its owner and is invisible to others', async () => {
    const id = await createDraft(alice);
    const [media] = await query<{ id: string }>(
      db,
      service,
      `insert into public.letter_media (letter_id, owner_id, media_type, storage_path, mime_type, file_size)
       values ($1::uuid, $2::uuid, 'photo', $2::uuid || '/' || $1::uuid || '/b.webp', 'image/webp', 10) returning id`,
      [id, alice],
    );
    await query(db, user(alice), `update public.letter_media set caption = 'Bahor' where id = $1`, [
      media!.id,
    ]);
    expect(
      await query(db, user(bob), 'select id from public.letter_media where id = $1', [media!.id]),
    ).toEqual([]);
    await expect(
      query(db, user(alice), `update public.letter_media set status = 'ready' where id = $1`, [
        media!.id,
      ]),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('recipient activity', () => {
  it('is readable by the letter’s owner only and written only by the server', async () => {
    const id = await createDraft(alice);
    await query(db, service, 'insert into public.letter_views (letter_id) values ($1)', [id]);
    await query(
      db,
      service,
      `insert into public.letter_reactions (letter_id, reaction_type, message) values ($1, 'cried', 'Rahmat')`,
      [id],
    );

    expect(
      await query(db, user(alice), 'select 1 from public.letter_views where letter_id = $1', [id]),
    ).toHaveLength(1);
    expect(
      await query(db, user(bob), 'select 1 from public.letter_reactions where letter_id = $1', [
        id,
      ]),
    ).toEqual([]);
    await expect(
      query(
        db,
        anon,
        `insert into public.letter_reactions (letter_id, reaction_type) values ($1, 'x')`,
        [id],
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      query(db, user(alice), 'insert into public.letter_views (letter_id) values ($1)', [id]),
    ).rejects.toThrow(/permission denied/);
  });

  it('stores no device, location or network data', async () => {
    const { rows } = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name in ('letter_views', 'letter_events', 'letter_reactions')`,
    );
    const names = rows.map((r) => r.column_name).join(' ');
    expect(names).not.toMatch(/device|ip|user_agent|location|country|city/);
  });
});

describe('entitlements', () => {
  it('are readable by their owner and writable only by the server', async () => {
    await query(
      db,
      service,
      `insert into public.subscriptions (user_id, plan_id, status) values ($1, 'maktubdosh', 'active')`,
      [bob],
    );
    expect(await query(db, user(alice), 'select 1 from public.subscriptions')).toEqual([]);
    expect(await query(db, user(bob), 'select plan_id from public.subscriptions')).toEqual([
      { plan_id: 'maktubdosh' },
    ]);
    await expect(
      query(
        db,
        user(alice),
        `insert into public.letter_credits (user_id, source) values ($1, 'grant')`,
        [alice],
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('rate limiting', () => {
  it('allows up to the limit in a window, then refuses', async () => {
    const hit = async () =>
      (
        await query<{ ok: boolean }>(db, service, `select public.rate_limit_hit('k1', 3, 60) as ok`)
      )[0]!.ok;
    expect([await hit(), await hit(), await hit(), await hit()]).toEqual([true, true, true, false]);
  });

  it('starts a new window once the old one has passed', async () => {
    await db.query(
      `insert into public.rate_limit_buckets (key, window_start, count) values ('k2', now() - interval '2 minutes', 99)`,
    );
    const [row] = await query<{ ok: boolean }>(
      db,
      service,
      `select public.rate_limit_hit('k2', 3, 60) as ok`,
    );
    expect(row!.ok).toBe(true);
  });

  it('cannot be called or inspected by users', async () => {
    await expect(
      query(db, user(alice), `select public.rate_limit_hit('k3', 1, 60)`),
    ).rejects.toThrow(/permission denied/);
    await expect(query(db, anon, 'select * from public.rate_limit_buckets')).rejects.toThrow(
      /permission denied/,
    );
    await expect(query(db, user(alice), 'select * from public.email_log')).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('storage', () => {
  it('creates the media bucket as private', async () => {
    const { rows } = await db.query(`select public from storage.buckets where id = 'letter-media'`);
    expect(rows).toEqual([{ public: false }]);
  });

  it('lets owners see and delete only objects in their own folder, and upload nothing directly', async () => {
    await db.query(
      `insert into storage.objects (bucket_id, name) values ('letter-media', $1), ('letter-media', $2)`,
      [`${alice}/l1/a.webp`, `${bob}/l2/b.webp`],
    );
    const seen = await query<{ name: string }>(
      db,
      user(alice),
      `select name from storage.objects where bucket_id = 'letter-media'`,
    );
    expect(seen.map((o) => o.name)).toEqual([`${alice}/l1/a.webp`]);

    const deleted = await query(
      db,
      user(alice),
      `delete from storage.objects where name = $1 returning name`,
      [`${bob}/l2/b.webp`],
    );
    expect(deleted).toEqual([]);

    await expect(
      query(
        db,
        user(alice),
        `insert into storage.objects (bucket_id, name) values ('letter-media', $1)`,
        [`${alice}/l1/c.webp`],
      ),
    ).rejects.toThrow(/row-level security/);
    expect(await query(db, anon, `select 1 from storage.objects`)).toEqual([]);
  });
});
