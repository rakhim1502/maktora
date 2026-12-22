// @vitest-environment node
/**
 * The admin panel's migration on real Postgres (PGlite): the numbers it
 * reports, what it never returns, who may call it, the append-only log, and
 * that a letter Maktora closed cannot get a link again.
 */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { overviewSchema, type AccountRecord, type LetterRecord } from '@/features/admin/model';
import { anon, createTestDatabase, createUser, query, service, user } from '../support/database';

let db: PGlite;
let amir: string;
let leyla: string;
let sealed: string;
let draft: string;

const SECRET = 'Sirli sarlavha';

async function createDraft(owner: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    db,
    user(owner),
    'insert into public.letters (owner_id, title, recipient_name) values ($1, $2, $2) returning id',
    [owner, SECRET],
  );
  return row!.id;
}

const publish = (id: string) =>
  query(
    db,
    service,
    `update public.letters set status = 'published', public_token_hash = $2,
       token_ciphertext = 'v1.x.y', published_at = coalesce(published_at, now()), revoked_at = null
     where id = $1`,
    [id, crypto.getRandomValues(new Uint8Array(32))],
  );

const accounts = (args = '') =>
  query<AccountRecord>(db, service, `select * from public.admin_accounts(${args})`);
const letters = (args = '') =>
  query<LetterRecord>(db, service, `select * from public.admin_letters(${args})`);

beforeAll(async () => {
  db = await createTestDatabase();
  amir = await createUser(db, { display_name: 'Amir' }, 'amir_k@example.com');
  leyla = await createUser(db, { display_name: 'Leyla 100%' }, 'leyla@example.com');
  sealed = await createDraft(amir);
  await query(
    db,
    user(amir),
    `insert into public.letter_chapters (letter_id, content, sort_order)
     values ($1, '{"type":"doc","content":[]}', 0)`,
    [sealed],
  );
  await publish(sealed);
  await query(db, service, 'update public.letters set first_opened_at = now() where id = $1', [
    sealed,
  ]);
  draft = await createDraft(amir);
  await query(
    db,
    service,
    `insert into public.email_log (kind, to_hash, provider, status) values ('delivery', repeat('a', 64), 'resend', 'sent')`,
  );
}, 60_000);

describe('admin_overview', () => {
  it('counts accounts, letters and messages, with every day present', async () => {
    const [row] = await query<{ o: unknown }>(
      db,
      service,
      `select public.admin_overview(30, 'Asia/Tashkent') as o`,
    );
    const overview = overviewSchema.parse(row!.o);
    expect(overview).toMatchObject({
      accounts: 2,
      accountsWeek: 2,
      blocked: 0,
      drafts: 1,
      sealed: 1,
      sealedWeek: 1,
      scheduled: 0,
      opened: 1,
      openedWeek: 1,
      replies: 0,
      mediaBytes: 0,
      messages: [{ channel: 'email', status: 'sent', count: 1 }],
    });
    expect(overview.daily).toHaveLength(30);
    expect(overview.daily.at(-1)).toMatchObject({ accounts: 2, sealed: 1, opened: 1 });
    expect(overview.daily[0]).toMatchObject({ accounts: 0, sealed: 0, opened: 0 });
  });
});

describe('admin_accounts', () => {
  it('lists accounts with their counts, and pages them', async () => {
    const all = await accounts();
    expect(all).toHaveLength(2);
    expect(all.find((a) => a.id === amir)).toMatchObject({
      email: 'amir_k@example.com',
      display_name: 'Amir',
      drafts: 1,
      sealed: 1,
      opened: 1,
      has_telegram: false,
      two_step: false,
      plan_id: null,
      total: 2,
    });
    const second = await accounts(`p_limit => 1, p_offset => 1`);
    expect(second).toHaveLength(1);
    expect(second[0]!.total).toBe(2);
  });

  it('searches plain text: "_" and "%" are not patterns', async () => {
    const find = async (q: string) =>
      (await query<AccountRecord>(db, service, 'select * from public.admin_accounts($1)', [q])).map(
        (a) => a.id,
      );
    expect(await find('AMIR')).toEqual([amir]);
    expect(await find('r_k@')).toEqual([amir]);
    expect(await find('_')).toEqual([amir]);
    expect(await find('%')).toEqual([leyla]);
    expect(await find('nobody')).toEqual([]);
  });

  it('shows the plan that counts, and unused letters', async () => {
    await query(
      db,
      service,
      `insert into public.subscriptions (user_id, plan_id, status, current_period_end, provider, provider_ref)
       values ($1, 'maktubdosh', 'active', now() + interval '1 month', 'admin', 'given'),
              ($1, 'atelier', 'active', now() - interval '1 day', 'payme', 'old')`,
      [leyla],
    );
    await query(
      db,
      service,
      `insert into public.letter_credits (user_id, source) values ($1, 'grant')`,
      [leyla],
    );
    const [row] = await accounts(`p_user => '${leyla}'`);
    expect(row).toMatchObject({
      plan_id: 'maktubdosh',
      plan_provider: 'admin',
      // The free first letter every account gets, and the one given above.
      unused_credits: 2,
    });
  });
});

describe('admin_letters', () => {
  it('filters, and finds one letter or one account’s letters', async () => {
    expect((await letters()).map((l) => l.id).sort()).toEqual([sealed, draft].sort());
    expect((await letters(`'sealed'`)).map((l) => l.id)).toEqual([sealed]);
    expect((await letters(`'opened'`)).map((l) => l.id)).toEqual([sealed]);
    expect(await letters(`'closed'`)).toEqual([]);
    expect(await letters(`p_owner => '${leyla}'`)).toEqual([]);
    expect((await letters(`p_letter => '${draft}'`)).map((l) => l.id)).toEqual([draft]);
  });
});

describe('privacy', () => {
  it('no answer carries a title, a recipient or words', async () => {
    const everything = [
      await accounts(),
      await letters(),
      await query(db, service, 'select public.admin_overview()'),
    ];
    expect(JSON.stringify(everything)).not.toContain(SECRET);
    expect(Object.keys((await letters())[0]!).sort()).toEqual([
      'closed_by_admin_at',
      'created_at',
      'expires_at',
      'first_opened_at',
      'id',
      'lock_type',
      'media_count',
      'owner_email',
      'owner_id',
      'owner_name',
      'published_at',
      'scheduled_at',
      'status',
      'total',
    ]);
  });

  it('visitors and signed-in users can call and read none of it', async () => {
    for (const actor of [anon, user(amir), user(amir, 'aal2')]) {
      for (const sql of [
        'select public.admin_overview()',
        'select * from public.admin_accounts()',
        'select * from public.admin_letters()',
        'select * from public.admin_actions',
        `insert into public.admin_actions (action) values ('grant_letter')`,
      ])
        await expect(query(db, actor, sql), sql).rejects.toThrow(/permission denied/);
    }
  });
});

describe('the log', () => {
  it('only grows, even for the server, and takes known actions only', async () => {
    await query(
      db,
      service,
      `insert into public.admin_actions (admin_id, action, target_user) values ($1, 'grant_letter', $2)`,
      [amir, leyla],
    );
    await expect(query(db, service, 'delete from public.admin_actions')).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      query(db, service, `update public.admin_actions set action = 'set_plan'`),
    ).rejects.toThrow(/permission denied/);
    await expect(
      query(db, service, `insert into public.admin_actions (action) values ('read_letter')`),
    ).rejects.toThrow(/check constraint/);
  });
});

describe('a letter Maktora closed', () => {
  it('cannot be published again until it is allowed', async () => {
    await query(
      db,
      service,
      `update public.letters set status = 'revoked', revoked_at = now(), public_token_hash = null,
         token_ciphertext = null, closed_by_admin_at = now() where id = $1`,
      [sealed],
    );
    expect((await letters(`'closed'`)).map((l) => l.id)).toEqual([sealed]);
    await expect(publish(sealed)).rejects.toThrow(/letters_closed_by_admin_has_no_link/);
    // Its sender can neither see nor clear the mark.
    await expect(
      query(db, user(amir), 'update public.letters set closed_by_admin_at = null where id = $1', [
        sealed,
      ]),
    ).rejects.toThrow(/permission denied/);

    await query(db, service, 'update public.letters set closed_by_admin_at = null where id = $1', [
      sealed,
    ]);
    await publish(sealed);
    expect((await letters(`'sealed'`)).map((l) => l.id)).toEqual([sealed]);
  });
});
