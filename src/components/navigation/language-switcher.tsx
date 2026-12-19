'use client';

import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';
import { locales, type Locale } from '@/i18n/routing';
import { cn } from '@/lib/utils/cn';

const SHORT: Record<Locale, string> = { uz: 'UZ', en: 'EN' };

/**
 * Language switcher: two short links, each named in its own language
 * ("O‘zbekcha", "English") with a matching `lang`/`hrefLang`.
 *
 * Switching keeps the current path. Choosing a language stores it in the
 * NEXT_LOCALE cookie (see src/i18n/routing.ts), so it's remembered.
 *
 * These are plain links to the language-prefixed address (`/uz/…`, `/en/…`),
 * loaded as a whole page: the proxy stores the choice in the cookie and, for
 * Uzbek, redirects to the unprefixed address. A client-side navigation here
 * changes the root layout (`<html lang>`), which Next.js does not always
 * apply on a soft navigation; a full load always arrives in the new
 * language. It also works without JavaScript.
 */
export function LanguageSwitcher({
  onDark = false,
  className,
}: {
  onDark?: boolean;
  className?: string;
}) {
  const t = useTranslations('language');
  const current = useLocale();
  const pathname = usePathname();

  return (
    <nav aria-label={t('switcherLabel')} className={cn('flex items-center', className)}>
      <ul className="m-0 flex list-none items-center gap-1 p-0 text-[13px] tracking-[0.06em]">
        {locales.map((locale, index) => {
          const active = locale === current;
          const href = pathname === '/' ? `/${locale}` : `/${locale}${pathname}`;
          return (
            <li key={locale} className="flex items-center gap-1">
              {index > 0 ? (
                <span aria-hidden className="text-gold">
                  ·
                </span>
              ) : null}
              <a
                href={href}
                lang={locale}
                hrefLang={locale}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'inline-flex min-h-11 min-w-8 items-center justify-center px-1 no-underline',
                  onDark
                    ? active
                      ? 'font-medium text-ivory hover:text-ivory'
                      : 'text-ivory/70 hover:text-ivory'
                    : active
                      ? 'font-medium text-burgundy hover:text-burgundy'
                      : 'text-ink-muted hover:text-ink',
                )}
              >
                {/* Accessible name "UZ O‘zbekcha" contains the visible text
                    (WCAG 2.5.3 Label in Name) and names the language in itself. */}
                {SHORT[locale]}
                <span className="sr-only"> {t(locale)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
