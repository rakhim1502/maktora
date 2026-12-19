/**
 * Account settings shared by the pages, the actions and the dev fixture (D7, D8).
 */

export type AnalyticsLevel = 'full' | 'basic' | 'off';
export type RetentionPolicy = 'never' | 'one_year' | 'after_open_30d';
export type SignatureStyle = 'script' | 'serif';

export const RETENTION_POLICIES: readonly RetentionPolicy[] = [
  'never',
  'one_year',
  'after_open_30d',
];

export interface AccountSettings {
  displayName: string;
  email: string | null;
  signatureStyle: SignatureStyle;
  notifyOnOpen: boolean;
  notifyOnReaction: boolean;
  notifyBeforeReveal: boolean;
  analyticsLevel: AnalyticsLevel;
  retentionPolicy: RetentionPolicy;
  twoStep: boolean;
}

export function analyticsLevelOf(value: string | null | undefined): AnalyticsLevel {
  return value === 'basic' || value === 'off' ? value : 'full';
}

/**
 * D8's two switches map onto one stored level:
 *   "Xat ochilganda xabar bering" (p2) on, "Ichkaridagi lahzalar" (p3) on  → full
 *   p2 on, p3 off                                                          → basic
 *   p2 off                                                                 → off
 * Moments without the opening make no sense, so p3 follows p2 off.
 */
export function analyticsSwitches(level: AnalyticsLevel): { opening: boolean; moments: boolean } {
  return { opening: level !== 'off', moments: level === 'full' };
}

export function analyticsLevelFrom(switches: {
  opening: boolean;
  moments: boolean;
}): AnalyticsLevel {
  if (!switches.opening) return 'off';
  return switches.moments ? 'full' : 'basic';
}

/** The words typed to confirm deleting the account (D8), in either language. */
export const DELETE_PHRASES = { uz: 'xatlarimni o‘chir', en: 'delete my letters' } as const;

/** Accepts any apostrophe for "o‘" and any case or surrounding spaces. */
export function matchesDeletePhrase(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const typed = value
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('en')
    .replace(/[`'ʻʼ‘’]/gu, '‘')
    .replace(/\s+/gu, ' ');
  return Object.values(DELETE_PHRASES).includes(
    typed as (typeof DELETE_PHRASES)[keyof typeof DELETE_PHRASES],
  );
}
