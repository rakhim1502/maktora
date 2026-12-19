import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isLocale, type Locale } from './routing';

export type LocaleParams = Promise<{ locale: string }>;

/**
 * Validates the `[locale]` route param, enables static rendering for it and
 * returns it typed. Unknown locales render the 404 page.
 */
export async function resolveLocaleParam(params: LocaleParams): Promise<Locale> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return locale;
}
