import { defineRouting } from 'next-intl/routing';

export const locales = ['uz', 'en'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'uz';

/**
 * Locale routing.
 *
 * - Uzbek is the default and is served WITHOUT a prefix (`/pricing`);
 *   English is prefixed (`/en/pricing`).
 * - The browser's Accept-Language header is deliberately ignored (see
 *   `src/proxy.ts`): every first visit is in Uzbek. When someone switches
 *   language, the choice is stored in the `NEXT_LOCALE` cookie and remembered.
 */
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: 'as-needed',
  localeCookie: {
    name: 'NEXT_LOCALE',
    // One year; the cookie only stores the language code.
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  },
});

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}
