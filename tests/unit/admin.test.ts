import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanAccountSearch,
  messageTotals,
  parseLetterFilter,
  planEnd,
  toAdminAccount,
  toAdminLetter,
  tokenFromLink,
  toPage,
  type AccountRecord,
  type LetterRecord,
} from '@/features/admin/model';
import { getAdminAccounts } from '@/lib/env';

const NOW = new Date('2026-12-22T10:00:00Z');
const TOKEN = 'Ab-_'.repeat(10) + 'xyz';
const asIs = (email: string | null) => email;

afterEach(() => vi.unstubAllEnvs());

describe('ADMIN_ACCOUNTS', () => {
  it('names nobody when unset or blank', () => {
    vi.stubEnv('ADMIN_ACCOUNTS', '');
    expect(getAdminAccounts().size).toBe(0);
    vi.stubEnv('ADMIN_ACCOUNTS', ' , ');
    expect(getAdminAccounts().size).toBe(0);
  });

  it('takes addresses and ids, ignoring case and spaces', () => {
    vi.stubEnv('ADMIN_ACCOUNTS', ' Owner@Example.com , AAAAAAAA-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    expect([...getAdminAccounts()]).toEqual([
      'owner@example.com',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    ]);
  });
});

describe('planEnd', () => {
  it('adds calendar months, stopping at the end of a short month', () => {
    expect(planEnd(1, NOW)).toBe('2027-01-22T10:00:00.000Z');
    expect(planEnd(12, NOW)).toBe('2027-12-22T10:00:00.000Z');
    expect(planEnd(1, new Date('2027-01-31T10:00:00Z'))).toBe('2027-02-28T10:00:00.000Z');
    expect(planEnd(3, new Date('2026-11-30T10:00:00Z'))).toBe('2027-02-28T10:00:00.000Z');
    expect(planEnd(null, NOW)).toBeNull();
  });
});

describe('tokenFromLink', () => {
  it('reads the token from a link in either language, or alone', () => {
    expect(TOKEN).toHaveLength(43);
    for (const link of [
      `https://maktora.example/letter/${TOKEN}`,
      ` https://maktora.example/en/letter/${TOKEN}?x=1 `,
      TOKEN,
    ])
      expect(tokenFromLink(link), link).toBe(TOKEN);
  });

  it('refuses anything else', () => {
    for (const link of ['', 'https://maktora.example/letter/sample', `${TOKEN}a`, null, 7])
      expect(tokenFromLink(link), String(link)).toBeNull();
  });
});

describe('search, filters and pages', () => {
  it('keeps "_" and "%" in a search, trims it and bounds its length', () => {
    expect(cleanAccountSearch('  a_b%c   d ')).toBe('a_b%c d');
    expect(cleanAccountSearch('x'.repeat(500))).toHaveLength(100);
    expect(cleanAccountSearch(['a'])).toBe('');
  });

  it('falls back to all letters for an unknown filter', () => {
    expect(parseLetterFilter('closed')).toBe('closed');
    expect(parseLetterFilter('drafts')).toBe('all');
  });

  it('counts pages, at least one', () => {
    expect(toPage([], 0, 1).pageCount).toBe(1);
    expect(toPage([], 41, 1).pageCount).toBe(3);
  });

  it('adds up messages per channel', () => {
    expect(
      messageTotals([
        { channel: 'email', status: 'sent', count: 4 },
        { channel: 'email', status: 'failed', count: 1 },
      ]),
    ).toEqual([
      { channel: 'email', sent: 4, notSent: 0, failed: 1 },
      { channel: 'telegram', sent: 0, notSent: 0, failed: 0 },
    ]);
  });
});

describe('rows from the database', () => {
  const account: AccountRecord = {
    id: 'a',
    email: 'amir@example.com',
    display_name: 'Amir',
    locale: 'uz',
    created_at: '2026-12-01T00:00:00Z',
    last_sign_in_at: null,
    banned_until: null,
    has_telegram: false,
    two_step: false,
    drafts: 1,
    sealed: 2,
    opened: 1,
    media_bytes: 0,
    plan_id: null,
    plan_until: null,
    plan_provider: null,
    unused_credits: 0,
    total: 1,
  };

  it('a block that has run out is not a block', () => {
    const blocked = (until: string | null) =>
      toAdminAccount({ ...account, banned_until: until }, NOW, asIs).blocked;
    expect(blocked(null)).toBe(false);
    expect(blocked('2026-12-22T09:59:00Z')).toBe(false);
    expect(blocked('2126-01-01T00:00:00Z')).toBe(true);
  });

  it('tells a plan given here from a paid one', () => {
    const plan = (provider: string) =>
      toAdminAccount({ ...account, plan_id: 'atelier', plan_provider: provider }, NOW, asIs).plan;
    expect(plan('admin')).toEqual({ id: 'atelier', until: null, fromPanel: true });
    expect(plan('payme')?.fromPanel).toBe(false);
  });

  it('shows a letter Maktora closed as closed, a scheduled one as scheduled', () => {
    const letter: LetterRecord = {
      id: 'l',
      owner_id: 'a',
      owner_name: 'Amir',
      owner_email: null,
      status: 'published',
      created_at: '2026-12-01T00:00:00Z',
      published_at: '2026-12-02T00:00:00Z',
      scheduled_at: '2026-12-31T00:00:00Z',
      expires_at: null,
      first_opened_at: null,
      closed_by_admin_at: null,
      lock_type: 'none',
      media_count: 2,
      total: 1,
    };
    expect(toAdminLetter(letter, NOW, asIs)).toMatchObject({
      state: 'scheduled',
      closed: false,
      locked: false,
      files: 2,
    });
    expect(
      toAdminLetter(
        { ...letter, status: 'revoked', closed_by_admin_at: '2026-12-20T00:00:00Z' },
        NOW,
        asIs,
      ),
    ).toMatchObject({ state: 'revoked', closed: true });
  });
});
