// @vitest-environment node
/**
 * Telegram accounts: one Telegram id per account and one account per Telegram
 * id, readable and writable only by the server, gone with the account. The
 * notification channel is the user's own setting; the send log accepts
 * Telegram messages.
 */
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, createTestDatabase, createUser, query, service, user } from '../support/database';

let db: PGlite;
let alice: string;
let bob: string;

beforeAll(async () => {
  db = await createTestDatabase();
  alice = await createUser(db, { display_name: 'Amir' });
  bob = await createUser(db, { display_name: 'Leyla' });
}, 60_000);

describe('telegram accounts', () => {
  it('the server links a Telegram id to an account', async () => {
    await query(
      db,
      service,
      `insert into public.telegram_accounts (user_id, telegram_id, display_name) values ($1, 987654321, 'Amir')`,
      [alice],
    );
    const rows = await query<{ messages_allowed: boolean }>(
      db,
      service,
      'select messages_allowed from public.telegram_accounts where telegram_id = 987654321',
    );
    expect(rows).toEqual([{ messages_allowed: true }]);
  });

  it('a Telegram id belongs to one account only', async () => {
    await expect(
      query(
        db,
        service,
        `insert into public.telegram_accounts (user_id, telegram_id) values ($1, 987654321)`,
        [bob],
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it('an account has one Telegram id only', async () => {
    await expect(
      query(
        db,
        service,
        `insert into public.telegram_accounts (user_id, telegram_id) values ($1, 111)`,
        [alice],
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it('signed-in users and visitors cannot read or write it, even their own row', async () => {
    await expect(query(db, user(alice), 'select * from public.telegram_accounts')).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      query(
        db,
        user(bob),
        `insert into public.telegram_accounts (user_id, telegram_id) values ($1, 222)`,
        [bob],
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(query(db, anon, 'select * from public.telegram_accounts')).rejects.toThrow(
      /permission denied/,
    );
  });

  it('goes with the account', async () => {
    const carol = await createUser(db, { display_name: 'Carol' });
    await query(
      db,
      service,
      `insert into public.telegram_accounts (user_id, telegram_id) values ($1, 333)`,
      [carol],
    );
    await db.query('delete from auth.users where id = $1', [carol]);
    const rows = await query(
      db,
      service,
      'select 1 from public.telegram_accounts where telegram_id = 333',
    );
    expect(rows).toHaveLength(0);
  });
});

describe('notification channel', () => {
  it('starts on email and the user may choose Telegram', async () => {
    const [before] = await query<{ notify_channel: string }>(
      db,
      user(bob),
      'select notify_channel from public.profiles where id = $1',
      [bob],
    );
    expect(before?.notify_channel).toBe('email');
    await query(
      db,
      user(bob),
      `update public.profiles set notify_channel = 'telegram' where id = $1`,
      [bob],
    );
    const [after] = await query<{ notify_channel: string }>(
      db,
      user(bob),
      'select notify_channel from public.profiles where id = $1',
      [bob],
    );
    expect(after?.notify_channel).toBe('telegram');
  });

  it('accepts only email or telegram', async () => {
    await expect(
      query(db, user(bob), `update public.profiles set notify_channel = 'sms' where id = $1`, [
        bob,
      ]),
    ).rejects.toThrow(/check constraint/);
  });
});

describe('send log', () => {
  it('records Telegram messages with their channel', async () => {
    await query(
      db,
      service,
      `insert into public.email_log (kind, to_hash, provider, status, channel)
       values ('letter.opened', repeat('a', 64), 'telegram', 'sent', 'telegram')`,
    );
    await expect(
      query(
        db,
        service,
        `insert into public.email_log (kind, to_hash, provider, status)
         values ('letter.opened', repeat('a', 64), 'pigeon', 'sent')`,
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe('telegram sign-in requests', () => {
  const hash = (c: string) => c.repeat(64);
  const insert = (over: Record<string, string | null> = {}) => {
    const row = {
      browser_hash: hash('a'),
      start_token: 'AbCdEfGhIjKlMnOpQrStUvWx',
      phone_hash: hash('b'),
      intent: 'signIn',
      user_id: null as string | null,
      ...over,
    };
    return query(
      db,
      service,
      `insert into public.telegram_logins (browser_hash, start_token, phone_hash, intent, user_id)
       values ($1, $2, $3, $4, $5) returning expires_at > now() + interval '14 minutes' as fresh,
       expires_at <= now() + interval '15 minutes' as short`,
      [row.browser_hash, row.start_token, row.phone_hash, row.intent, row.user_id],
    );
  };

  it('the server keeps a request for fifteen minutes, with hashes only', async () => {
    expect(await insert()).toEqual([{ fresh: true, short: true }]);
  });

  it('a start token is unique and safe for a t.me link', async () => {
    await expect(insert()).rejects.toThrow(/duplicate key/);
    await expect(insert({ start_token: 'has spaces and is long enough' })).rejects.toThrow(
      /check constraint/,
    );
  });

  it('linking names the account that asked; signing in names none', async () => {
    await expect(insert({ start_token: 'link-without-user-123', intent: 'link' })).rejects.toThrow(
      /check constraint/,
    );
    await expect(insert({ start_token: 'signin-with-user-1234', user_id: alice })).rejects.toThrow(
      /check constraint/,
    );
    expect(
      await insert({ start_token: 'link-with-user-123456', intent: 'link', user_id: bob }),
    ).toHaveLength(1);
  });

  it('signed-in users and visitors cannot read or write it', async () => {
    for (const role of [user(alice), anon]) {
      await expect(query(db, role, 'select * from public.telegram_logins')).rejects.toThrow(
        /permission denied/,
      );
      await expect(
        query(db, role, `update public.telegram_logins set attempts = 0`),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('goes with the account that asked to link', async () => {
    await db.query('delete from auth.users where id = $1', [bob]);
    const rows = await query(
      db,
      service,
      `select 1 from public.telegram_logins where start_token = 'link-with-user-123456'`,
    );
    expect(rows).toEqual([]);
  });
});
