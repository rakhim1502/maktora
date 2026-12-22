import { vi } from 'vitest';

/**
 * A recording stand-in for the Supabase JS client, for testing server actions
 * without a network. Every query is captured (table, operation, payload,
 * filters) and answered from a per-"table:operation" queue the test fills;
 * an empty queue answers `{ data: null, error: null }`.
 *
 * Row Level Security is not simulated here — that is what the PGlite database
 * tests are for. These tests check what the actions ask for and how they
 * treat every answer.
 */

export type Operation = 'select' | 'insert' | 'update' | 'delete' | 'upsert';

export interface RecordedQuery {
  table: string;
  op: Operation;
  payload?: unknown;
  /** Filters in call order, e.g. ['eq', 'id', '…'] or ['is', 'consumed_at', null]. */
  filters: unknown[][];
}

export interface Answer {
  data: unknown;
  error: { code?: string; message?: string } | null;
}

const FILTERS = [
  'eq',
  'neq',
  'is',
  'not',
  'or',
  'in',
  'gt',
  'gte',
  'lt',
  'lte',
  'order',
  'limit',
  'range',
] as const;

export function fakeSupabase() {
  const queries: RecordedQuery[] = [];
  const answers = new Map<string, Answer[]>();

  const answer = (query: RecordedQuery): Promise<Answer> => {
    const queue = answers.get(`${query.table}:${query.op}`);
    return Promise.resolve(queue?.shift() ?? { data: null, error: null });
  };

  const from = (table: string) => {
    const query: RecordedQuery = { table, op: 'select', filters: [] };
    let started = false;
    const builder: Record<string, unknown> = {};
    const start = (op: Operation, payload?: unknown) => {
      // `.insert(…).select(…)` keeps the write; a bare `.select()` is a read.
      if (!started) {
        query.op = op;
        query.payload = payload;
        started = true;
        queries.push(query);
      }
      return builder;
    };
    builder.select = () => start('select');
    builder.insert = (payload: unknown) => start('insert', payload);
    builder.update = (payload: unknown) => start('update', payload);
    builder.upsert = (payload: unknown) => start('upsert', payload);
    builder.delete = () => start('delete');
    for (const name of FILTERS) {
      builder[name] = (...args: unknown[]) => {
        query.filters.push([name, ...args]);
        return builder;
      };
    }
    builder.single = () => answer(query);
    builder.maybeSingle = () => answer(query);
    builder.then = (resolve: (a: Answer) => unknown, reject: (e: unknown) => unknown) =>
      answer(query).then(resolve, reject);
    return builder;
  };

  const bucket = {
    remove: vi.fn(async (_paths: string[]) => ({ data: [], error: null })),
    copy: vi.fn(async (_from: string, to: string) => ({
      data: { path: to } as { path: string } | null,
      error: null as { message: string } | null,
    })),
    createSignedUploadUrl: vi.fn(async (path: string) => ({
      data: { signedUrl: `https://storage.test/upload/${path}?token=t`, path, token: 't' },
      error: null as { message: string } | null,
    })),
    createSignedUrl: vi.fn(async (path: string, _seconds: number) => ({
      data: { signedUrl: `https://storage.test/object/${path}?token=s` } as {
        signedUrl: string;
      } | null,
      error: null as { message: string } | null,
    })),
    createSignedUrls: vi.fn(async (paths: string[], _seconds: number) => ({
      data: paths.map((path) => ({
        path,
        signedUrl: `https://storage.test/object/${path}?token=s`,
      })),
      error: null as { message: string } | null,
    })),
  };
  const storage = { from: vi.fn((_bucket: string) => bucket) };
  const users = new Map<
    string,
    { id: string; email: string | null; email_confirmed_at?: string | null }
  >();
  const auth = {
    admin: {
      getUserById: vi.fn(async (id: string) => ({
        data: { user: users.get(id) ?? null },
        error: null,
      })),
      updateUserById: vi.fn(async (id: string, _changes: Record<string, unknown>) => ({
        data: { user: users.get(id) ?? null },
        error: null as { message: string } | null,
      })),
    },
  };

  return {
    client: { from, storage, auth },
    /** Accounts the service-role client can look up (auth.admin.getUserById). */
    users,
    bucket,
    queries,
    /** Queues one answer for the next `table:op` query (in order). */
    respond(key: `${string}:${Operation}`, ...queued: Answer[]) {
      answers.set(key, [...(answers.get(key) ?? []), ...queued]);
    },
    /** The recorded queries for one table and operation. */
    find(table: string, op: Operation) {
      return queries.filter((q) => q.table === table && q.op === op);
    },
  };
}

export type FakeSupabase = ReturnType<typeof fakeSupabase>;

export const ok = (data: unknown): Answer => ({ data, error: null });
export const err = (code: string, message = 'stand-in error'): Answer => ({
  data: null,
  error: { code, message },
});
