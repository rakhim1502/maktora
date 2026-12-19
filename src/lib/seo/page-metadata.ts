import type { Metadata } from 'next';
import { getPathname } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';

/**
 * Per-page metadata: title, description, canonical URL and hreflang
 * alternates for every locale (Uzbek unprefixed, English under /en).
 * `metadataBase` comes from the root layout.
 */
export function pageMetadata({
  locale,
  path,
  title,
  description,
  noIndex = false,
}: {
  locale: Locale;
  /** Locale-agnostic path, e.g. "/pricing". */
  path: string;
  title: string;
  description?: string;
  noIndex?: boolean;
}): Metadata {
  const languages: Record<string, string> = Object.fromEntries(
    routing.locales.map((l) => [l, getPathname({ locale: l, href: path })]),
  );
  languages['x-default'] = getPathname({ locale: routing.defaultLocale, href: path });
  const canonical = getPathname({ locale, href: path });

  return {
    title,
    description,
    alternates: { canonical, languages },
    openGraph: { title, description, url: canonical },
    ...(noIndex ? { robots: { index: false, follow: true } } : {}),
  };
}
