import type { LetterState } from '@/features/dashboard/model';
import {
  ADMIN_PAGE_SIZE,
  OVERVIEW_DAYS,
  toPage,
  type AdminAccount,
  type AdminLetter,
  type AdminLogEntry,
  type AdminOverview,
  type AdminPage,
  type LetterFilter,
  type SystemStatus,
} from './model';

/**
 * DEVELOPMENT FIXTURE — the admin panel over made-up accounts and letters, for
 * /dev/admin (design review and end-to-end tests without a Supabase project).
 * Never used by the real panel.
 */

export interface AdminFixture {
  now: string;
  /** The signed-in admin's own account. */
  selfId: string;
  overview: AdminOverview;
  system: SystemStatus;
  accounts: AdminAccount[];
  letters: AdminLetter[];
  log: AdminLogEntry[];
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const NAMES = [
  'Rustam',
  'Leyla Karimova',
  'Amir',
  'Nodira',
  'Sardor',
  'Malika',
  'Jasur',
  'Dilnoza',
  'Bekzod',
  'Zuhra',
  'Otabek',
  'Kamola',
  'Timur',
  'Sevara',
  'Farruh',
  'Gulnora',
  'Anvar',
  'Shahzoda',
  'Ulug‘bek',
  'Mohira',
  'Davron',
  'Laylo',
  'Sherzod',
  'Feruza',
];

const id = (prefix: string, n: number) =>
  `${prefix}${String(n).padStart(7, '0')}-0000-4000-8000-000000000000`;

export const FIXTURE_ADMIN_ID = id('a', 1);
export const FIXTURE_ACCOUNT_ID = id('a', 2);
/** Finding "https://…/letter/<43 characters>" leads to this letter. */
export const FIXTURE_REPORTED_ID = id('b', 3);

const STATES: LetterState[] = ['opened', 'scheduled', 'delivered', 'draft', 'opened', 'revoked'];

export function adminFixture(now = new Date()): AdminFixture {
  const at = (offset: number) => new Date(now.getTime() + offset).toISOString();

  const accounts = NAMES.map((name, i): AdminAccount => {
    const telegramOnly = i % 7 === 5;
    return {
      id: id('a', i + 1),
      name: i === 9 ? null : name,
      email: telegramOnly ? null : `user${i + 1}@example.com`,
      locale: i % 5 === 4 ? 'en' : 'uz',
      joinedAt: at(-(i * 1.6 + 0.2) * DAY),
      lastSignInAt: i === 11 ? null : at(-(i * 0.7 + 0.1) * DAY),
      blocked: i === 6,
      telegram: telegramOnly || i % 4 === 1,
      twoStep: i === 0,
      drafts: i % 3,
      sealed: (i * 5) % 8,
      opened: Math.floor(((i * 5) % 8) / 2),
      mediaBytes: ((i * 37) % 90) * 1024 * 1024,
      plan:
        i === 1
          ? { id: 'maktubdosh', until: at(24 * DAY), fromPanel: true }
          : i === 4
            ? { id: 'atelier', until: at(210 * DAY), fromPanel: false }
            : null,
      unusedLetters: i % 6 === 2 ? 1 : 0,
    };
  });

  const letters = Array.from({ length: 46 }, (_, i): AdminLetter => {
    const owner = accounts[(i * 7 + 1) % accounts.length]!;
    const state = STATES[i % STATES.length]!;
    const sealed = state !== 'draft';
    return {
      id: id('b', i + 1),
      ownerId: owner.id,
      ownerName: owner.name,
      ownerEmail: owner.email,
      state,
      createdAt: at(-(i + 1) * 0.6 * DAY),
      sealedAt: sealed ? at(-(i + 0.5) * 0.6 * DAY) : null,
      opensAt: state === 'scheduled' ? at((i + 3) * DAY) : null,
      openedAt: state === 'opened' ? at(-i * 0.5 * DAY) : null,
      closed: i === 5,
      locked: i % 4 === 0,
      files: (i * 3) % 7,
    };
  });

  const daily = Array.from({ length: OVERVIEW_DAYS }, (_, i) => {
    const wave = (k: number) => Math.round(3 + 3 * Math.sin(i / 2.4 + k) + i / 6);
    return {
      day: at((i - OVERVIEW_DAYS + 1) * DAY).slice(0, 10),
      accounts: Math.max(0, wave(0) - 2),
      sealed: Math.max(0, wave(1)),
      opened: Math.max(0, wave(2) - 1),
    };
  });

  return {
    now: now.toISOString(),
    selfId: FIXTURE_ADMIN_ID,
    accounts,
    letters,
    overview: {
      accounts: 1284,
      accountsWeek: 41,
      blocked: 1,
      drafts: 312,
      sealed: 2067,
      sealedWeek: 58,
      scheduled: 94,
      opened: 1733,
      openedWeek: 47,
      replies: 806,
      mediaBytes: 7.4 * 1024 ** 3,
      daily,
      messages: [
        { channel: 'email', status: 'sent', count: 212 },
        { channel: 'email', status: 'failed', count: 3 },
        { channel: 'telegram', status: 'sent', count: 148 },
        { channel: 'telegram', status: 'not_sent', count: 6 },
      ],
    },
    system: { email: true, telegram: true, jobs: true, links: true, locks: false, testSite: false },
    log: [
      {
        id: id('c', 1),
        action: 'close_letter',
        at: at(-2 * HOUR),
        targetUser: letters[5]!.ownerId,
        targetLetter: letters[5]!.id,
        plan: null,
      },
      {
        id: id('c', 2),
        action: 'block_account',
        at: at(-DAY),
        targetUser: id('a', 7),
        targetLetter: null,
        plan: null,
      },
      {
        id: id('c', 3),
        action: 'set_plan',
        at: at(-6 * DAY),
        targetUser: FIXTURE_ACCOUNT_ID,
        targetLetter: null,
        plan: 'maktubdosh',
      },
    ],
  };
}

function slice<T>(items: T[], page: number): AdminPage<T> {
  const from = (page - 1) * ADMIN_PAGE_SIZE;
  return toPage(items.slice(from, from + ADMIN_PAGE_SIZE), items.length, page);
}

/** Mirrors public.admin_accounts: a plain-text search over name and address. */
export function fixtureAccounts(accounts: AdminAccount[], q: string, page: number) {
  const needle = q.toLowerCase();
  return slice(
    accounts.filter((a) =>
      [a.name, a.email].some((text) => (text ?? '').toLowerCase().includes(needle)),
    ),
    page,
  );
}

/** Mirrors public.admin_letters. */
export function fixtureLetters(
  letters: AdminLetter[],
  input: { filter: LetterFilter; owner?: string; letter?: string; page: number },
) {
  return slice(
    letters.filter(
      (l) =>
        (!input.owner || l.ownerId === input.owner) &&
        (!input.letter || l.id === input.letter) &&
        (input.filter === 'all' ||
          (input.filter === 'sealed' && l.state !== 'draft' && l.state !== 'revoked') ||
          (input.filter === 'opened' && l.openedAt !== null) ||
          (input.filter === 'closed' && l.closed)),
    ),
    input.page,
  );
}
