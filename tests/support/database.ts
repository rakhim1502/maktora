import { PGlite, type Transaction } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A fresh in-process Postgres (PGlite) with the Supabase platform stand-in and
 * every migration in supabase/migrations applied, in filename order — the same
 * order `supabase db push` uses.
 */
export async function createTestDatabase(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(join(process.cwd(), 'tests/support/supabase-platform.sql'), 'utf8'));
  const dir = join(process.cwd(), 'supabase/migrations');
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    try {
      await db.exec(readFileSync(join(dir, file), 'utf8'));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }
  return db;
}

export type Actor =
  | { role: 'anon' }
  | { role: 'authenticated'; userId: string; aal?: 'aal1' | 'aal2' }
  | { role: 'service_role' };

export const anon: Actor = { role: 'anon' };
export const service: Actor = { role: 'service_role' };
export const user = (userId: string, aal: 'aal1' | 'aal2' = 'aal1'): Actor => ({
  role: 'authenticated',
  userId,
  aal,
});

/**
 * Runs `fn` as an API role, the way PostgREST does: SET LOCAL ROLE plus the
 * JWT claims, inside a transaction that is rolled back on error.
 */
export async function as<T>(
  db: PGlite,
  actor: Actor,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const claims =
      actor.role === 'authenticated'
        ? { sub: actor.userId, role: actor.role, aal: actor.aal ?? 'aal1' }
        : { role: actor.role };
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await tx.exec(`set local role ${actor.role}`);
    return fn(tx);
  });
}

/** Convenience: one query as `actor`, returning its rows. */
export async function query<R = Record<string, unknown>>(
  db: PGlite,
  actor: Actor,
  sql: string,
  params: unknown[] = [],
): Promise<R[]> {
  return as(db, actor, async (tx) => (await tx.query<R>(sql, params)).rows);
}

/** Creates an auth user (as the platform would on sign-up) and returns its id. */
export async function createUser(
  db: PGlite,
  meta: Record<string, unknown> = {},
  email = `${crypto.randomUUID()}@example.com`,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
    [email, JSON.stringify(meta)],
  );
  return rows[0]!.id;
}
