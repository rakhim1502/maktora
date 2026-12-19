import { useLocale, useTranslations } from 'next-intl';
import { letterTabRoutes } from '@/config/routes';
import { LETTER_TABS, type LetterCounts, type LetterTab } from '@/features/dashboard/model';
import { getPathname, Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/**
 * "Xatlarni saralash" (D2–D5): the tabs with their counts, and the search
 * box. Search is a plain GET form, so it works before any script loads and
 * the results have their own address.
 */
export function LetterTabs({
  active,
  counts,
  q,
}: {
  active: LetterTab;
  counts: LetterCounts;
  q: string;
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale() as 'uz' | 'en';
  const action = getPathname({ href: letterTabRoutes[active], locale });

  return (
    <nav
      aria-label={t('tabsLabel')}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-ink/16"
    >
      <ul className="m-0 -mb-px flex max-w-full [scrollbar-width:none] list-none gap-7 overflow-x-auto p-0">
        {LETTER_TABS.map((tab) => {
          const current = tab === active;
          return (
            <li key={tab} className="flex">
              <Link
                href={q ? { pathname: letterTabRoutes[tab], query: { q } } : letterTabRoutes[tab]}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex min-h-[46px] items-center gap-2 border-b-2 text-[14px] whitespace-nowrap no-underline',
                  current
                    ? 'border-burgundy font-medium text-ink hover:text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink',
                )}
              >
                {t(`tabs.${tab}`)}
                <span className="text-[12px] font-normal text-ink-muted">{counts[tab]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <form role="search" method="get" action={action} className="flex items-center gap-2.5 pb-1.5">
        <label htmlFor="letter-search" className="text-[12px] text-ink-muted">
          {t('search.label')}
        </label>
        <input
          id="letter-search"
          type="search"
          name="q"
          defaultValue={q}
          maxLength={60}
          placeholder={t('search.placeholder')}
          className="min-h-11 w-[200px] max-w-[60vw] rounded-xs border border-ink/30 bg-paper px-3 text-[13px] text-ink"
        />
        <button type="submit" className="sr-only">
          {t('search.submit')}
        </button>
      </form>
    </nav>
  );
}
