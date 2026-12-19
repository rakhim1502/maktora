// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PLANS, PRE_BILLING_ACCESS } from '@/config/plans';
import {
  activeSubscription,
  resolveEntitlements,
  type CreditInput,
  type SubscriptionInput,
  isCreditInput,
  isSubscriptionInput,
} from '@/features/billing/entitlements';
import { dayPart, deskDate, safeTimeZone } from '@/lib/utils/time';

const now = new Date('2026-12-17T12:00:00Z');
const free: CreditInput = { source: 'free_first', consumed_at: null };
const used: CreditInput = { source: 'free_first', consumed_at: '2026-12-01T00:00:00Z' };
const maktubdosh = (over: Partial<SubscriptionInput> = {}): SubscriptionInput => ({
  plan_id: 'maktubdosh',
  status: 'active',
  current_period_end: '2027-01-17T00:00:00Z',
  ...over,
});

describe('entitlements once billing is live (no pre-billing access)', () => {
  const resolve = (subscriptions: SubscriptionInput[], credits: CreditInput[]) =>
    resolveEntitlements({ subscriptions, credits, now }, null);

  it('a new account seals its free first letter with Single-letter limits', () => {
    expect(resolve([], [free])).toMatchObject({
      plan: 'single',
      limits: PLANS.single.limits,
      source: 'credit',
      canPublish: true,
      unusedCredits: 1,
      label: 'free',
    });
  });

  it('without credits or a subscription nothing can be sealed', () => {
    expect(resolve([], [used])).toMatchObject({ plan: null, canPublish: false, label: null });
  });

  it('a live subscription wins, with its own limits', () => {
    expect(resolve([maktubdosh()], [used])).toMatchObject({
      plan: 'maktubdosh',
      limits: PLANS.maktubdosh.limits,
      source: 'subscription',
      label: 'maktubdosh',
    });
  });

  it('ignores cancelled, unpaid and expired subscriptions', () => {
    for (const sub of [
      maktubdosh({ status: 'canceled' }),
      maktubdosh({ status: 'past_due' }),
      maktubdosh({ current_period_end: '2026-12-01T00:00:00Z' }),
    ]) {
      expect(activeSubscription([sub], now)).toBeNull();
      expect(resolve([sub], [used]).canPublish).toBe(false);
    }
  });

  it('prefers Atelier when both subscriptions are live', () => {
    expect(
      activeSubscription([maktubdosh(), maktubdosh({ plan_id: 'atelier' })], now)?.plan_id,
    ).toBe('atelier');
  });
});

describe('entitlements before billing exists', () => {
  it('gives every account the configured plan, without counting letters', () => {
    expect(PRE_BILLING_ACCESS).not.toBeNull();
    const result = resolveEntitlements({ subscriptions: [], credits: [used], now });
    expect(result).toMatchObject({
      plan: PRE_BILLING_ACCESS,
      source: 'preBilling',
      canPublish: true,
    });
    // The account card still tells the truth: no plan was bought.
    expect(result.label).toBeNull();
  });
});

describe('desk greeting and date', () => {
  it('names the part of the day in the account’s time zone', () => {
    const at = (iso: string, tz = 'Asia/Tashkent') => dayPart(new Date(iso), tz);
    // Tashkent is UTC+5.
    expect(at('2026-12-17T03:00:00Z')).toBe('morning');
    expect(at('2026-12-17T08:00:00Z')).toBe('day');
    expect(at('2026-12-17T15:00:00Z')).toBe('evening');
    expect(at('2026-12-17T19:00:00Z')).toBe('night');
    expect(at('2026-12-17T19:00:00Z', 'America/New_York')).toBe('day');
  });

  it('formats the date like the design and survives a bad zone', () => {
    expect(deskDate(new Date('2026-12-15T15:00:00Z'), 'uz', 'Asia/Tashkent')).toBe(
      'Seshanba, 15-dekabr',
    );
    expect(deskDate(new Date('2026-12-15T15:00:00Z'), 'en', 'Asia/Tashkent')).toBe(
      'Tuesday 15 December',
    );
    expect(safeTimeZone('Mars/Olympus')).toBe('Asia/Tashkent');
    expect(safeTimeZone(null)).toBe('Asia/Tashkent');
    expect(safeTimeZone('Europe/Istanbul')).toBe('Europe/Istanbul');
  });
});

describe('rows from the database', () => {
  it('keeps only plans, statuses and credit sources this code knows', () => {
    const row = { plan_id: 'maktubdosh', status: 'active', current_period_end: null };
    expect(isSubscriptionInput(row)).toBe(true);
    expect(isSubscriptionInput({ ...row, plan_id: 'platinum' })).toBe(false);
    expect(isSubscriptionInput({ ...row, status: 'paused' })).toBe(false);
    expect(isCreditInput({ source: 'free_first', consumed_at: null })).toBe(true);
    expect(isCreditInput({ source: 'gift', consumed_at: null })).toBe(false);
  });
});
