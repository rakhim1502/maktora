/**
 * Plans and entitlements (design-reference/Pricing.dc.html, decision #5).
 *
 * This file only describes what each plan includes and what it costs. It
 * contains no payment logic: billing is integrated later behind a
 * `BillingProvider`, which maps a user's purchases/subscription to one of
 * these plan ids. The studio and the server enforce the `limits` below.
 *
 * PRICES ARE DELIBERATELY BLANK (`null`) until the owner provides them. The UI
 * shows "price coming soon" for a null price; never put a placeholder number
 * here.
 */

export type CurrencyCode = 'UZS' | 'USD';

export interface Price {
  /** Amount in the currency's major unit (so'm, dollars). */
  amount: number;
  currency: CurrencyCode;
}

export type BillingPeriod = 'month' | 'year';

export type PlanId = 'single' | 'maktubdosh' | 'atelier';

export interface PlanLimits {
  /** Letters that can be sealed per billing period; `null` = unlimited. */
  lettersPerPeriod: number | null;
  photosPerLetter: number;
  voiceNoteSeconds: number;
  film: boolean;
  hiddenPage: boolean;
  /** Password, secret question and scheduled opening. */
  locksAndScheduling: boolean;
  atelierTemplates: boolean;
  /** Reactions, replies and opening statistics. */
  analytics: boolean;
  /** How long a sealed link stays open; `null` = while the account exists. */
  linkLifetimeDays: number | null;
}

interface PlanBase {
  id: PlanId;
  limits: PlanLimits;
}

export interface SingleLetterPlan extends PlanBase {
  id: 'single';
  kind: 'perLetter';
  price: Price | null;
}

export interface SubscriptionPlan extends PlanBase {
  id: 'maktubdosh';
  kind: 'subscription';
  prices: Record<BillingPeriod, Price | null>;
}

export interface CustomPlan extends PlanBase {
  id: 'atelier';
  kind: 'custom';
  /** Shown as "from …". */
  priceFrom: Price | null;
}

export type Plan = SingleLetterPlan | SubscriptionPlan | CustomPlan;

export const PLANS = {
  single: {
    id: 'single',
    kind: 'perLetter',
    price: null,
    limits: {
      lettersPerPeriod: 1,
      photosPerLetter: 10,
      voiceNoteSeconds: 120,
      film: false,
      hiddenPage: false,
      locksAndScheduling: true,
      atelierTemplates: false,
      analytics: false,
      linkLifetimeDays: 365,
    },
  },
  maktubdosh: {
    id: 'maktubdosh',
    kind: 'subscription',
    prices: { month: null, year: null },
    limits: {
      lettersPerPeriod: null,
      photosPerLetter: 20,
      voiceNoteSeconds: 120,
      film: true,
      hiddenPage: true,
      locksAndScheduling: true,
      atelierTemplates: true,
      analytics: true,
      linkLifetimeDays: null,
    },
  },
  atelier: {
    id: 'atelier',
    kind: 'custom',
    priceFrom: null,
    limits: {
      lettersPerPeriod: null,
      photosPerLetter: 20,
      voiceNoteSeconds: 120,
      film: true,
      hiddenPage: true,
      locksAndScheduling: true,
      atelierTemplates: true,
      analytics: true,
      linkLifetimeDays: null,
    },
  },
} as const satisfies { [K in PlanId]: Plan & { id: K } };

/** A single letter on an Atelye paper, bought without a subscription. */
export const ATELIER_LETTER_PRICE: Price | null = null;

/**
 * Every new account's first letter is free and carries the Single letter
 * entitlements (Pricing: "Birinchi xatingiz bepul").
 */
export const FREE_FIRST_LETTER_PLAN: PlanId = 'single';

/**
 * Access before billing exists. Nothing can be bought yet, so a credit-only
 * rule would leave every account stuck after its free first letter. Until a
 * payment provider is integrated, every account gets THIS plan's limits and
 * letters are not counted. Set to `null` when billing goes live; from then on
 * subscriptions and letter credits alone decide.
 */
export const PRE_BILLING_ACCESS: PlanId | null = 'maktubdosh';

/** The most generous limits on offer, for marketing copy such as "up to 20 photos". */
export const MAX_PHOTOS_PER_LETTER = Math.max(
  ...Object.values(PLANS).map((p) => p.limits.photosPerLetter),
);

/**
 * Formats a price for display, or returns `null` when the price has not been
 * set yet, so callers render their "coming soon" text instead of a number.
 */
export function formatPrice(price: Price | null, locale: string): string | null {
  if (!price) return null;
  return new Intl.NumberFormat(locale === 'uz' ? 'uz-UZ' : 'en-US', {
    style: 'currency',
    currency: price.currency,
    maximumFractionDigits: price.currency === 'UZS' ? 0 : 2,
  }).format(price.amount);
}
