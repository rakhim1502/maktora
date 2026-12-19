import type { Locale } from '@/i18n/routing';
import type messages from '@/i18n/messages/uz.json';

/**
 * Type-safe translations: `t('nav.pricing')` is checked at compile time
 * against the Uzbek (source) catalogue. A unit test keeps `en.json` in exact
 * key parity with `uz.json`.
 */
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
