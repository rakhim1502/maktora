import { PLANS, PRE_BILLING_ACCESS, type PlanId, type PlanLimits } from '@/config/plans';

/**
 * What an account may do, derived from what it has (subscriptions, letter
 * credits) and the plan catalogue. Pure, so it is unit-tested without a
 * database; the server module loads the rows and calls this.
 *
 * Payment is not implemented. A future billing integration only has to write
 * `subscriptions` and `letter_credits` rows; this logic stays the same.
 */

export interface SubscriptionInput {
  plan_id: 'maktubdosh' | 'atelier';
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  current_period_end: string | null;
}

export interface CreditInput {
  source: 'free_first' | 'purchase' | 'grant';
  consumed_at: string | null;
}

export type AccessSource = 'subscription' | 'credit' | 'preBilling' | 'none';

export interface Entitlements {
  /** The plan whose limits apply to the next letter, or null if none can be sealed. */
  plan: PlanId | null;
  limits: PlanLimits | null;
  source: AccessSource;
  /** Can the account seal (publish) another letter right now? */
  canPublish: boolean;
  /** Unused single-letter credits. */
  unusedCredits: number;
  /** For the account card: what to call the account's standing. */
  label: 'maktubdosh' | 'atelier' | 'free' | 'single' | null;
}

const LIVE_STATUSES = new Set(['active', 'trialing']);

const PLAN_IDS: readonly string[] = [
  'maktubdosh',
  'atelier',
] satisfies SubscriptionInput['plan_id'][];
const SUBSCRIPTION_STATUSES: readonly string[] = [
  'active',
  'trialing',
  'past_due',
  'canceled',
] satisfies SubscriptionInput['status'][];
const CREDIT_SOURCES: readonly string[] = [
  'free_first',
  'purchase',
  'grant',
] satisfies CreditInput['source'][];

/**
 * The database stores these as text with CHECK constraints, so its rows type
 * them as plain strings. Rows are narrowed here, at the boundary: a value this
 * code does not know (say, a plan added later) is ignored rather than trusted.
 */
export function isSubscriptionInput(row: {
  plan_id: string;
  status: string;
  current_period_end: string | null;
}): row is SubscriptionInput {
  return PLAN_IDS.includes(row.plan_id) && SUBSCRIPTION_STATUSES.includes(row.status);
}

export function isCreditInput(row: {
  source: string;
  consumed_at: string | null;
}): row is CreditInput {
  return CREDIT_SOURCES.includes(row.source);
}

export function activeSubscription(
  subscriptions: readonly SubscriptionInput[],
  now: Date,
): SubscriptionInput | null {
  const live = subscriptions.filter(
    (s) =>
      LIVE_STATUSES.has(s.status) &&
      (s.current_period_end === null || new Date(s.current_period_end).getTime() > now.getTime()),
  );
  // Atelier outranks Maktubdosh if both exist.
  return live.find((s) => s.plan_id === 'atelier') ?? live[0] ?? null;
}

export function resolveEntitlements(
  input: {
    subscriptions: readonly SubscriptionInput[];
    credits: readonly CreditInput[];
    now: Date;
  },
  preBillingAccess: PlanId | null = PRE_BILLING_ACCESS,
): Entitlements {
  const subscription = activeSubscription(input.subscriptions, input.now);
  const unused = input.credits.filter((c) => c.consumed_at === null);
  const label: Entitlements['label'] = subscription
    ? subscription.plan_id
    : unused.some((c) => c.source === 'free_first')
      ? 'free'
      : unused.length > 0
        ? 'single'
        : null;

  if (subscription) {
    return {
      plan: subscription.plan_id,
      limits: PLANS[subscription.plan_id].limits,
      source: 'subscription',
      canPublish: true,
      unusedCredits: unused.length,
      label,
    };
  }

  if (preBillingAccess) {
    return {
      plan: preBillingAccess,
      limits: PLANS[preBillingAccess].limits,
      source: 'preBilling',
      canPublish: true,
      unusedCredits: unused.length,
      label,
    };
  }

  if (unused.length > 0) {
    return {
      plan: 'single',
      limits: PLANS.single.limits,
      source: 'credit',
      canPublish: true,
      unusedCredits: unused.length,
      label,
    };
  }

  return { plan: null, limits: null, source: 'none', canPublish: false, unusedCredits: 0, label };
}
