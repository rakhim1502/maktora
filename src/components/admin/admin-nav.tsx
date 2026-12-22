'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { adminRoutes, routes } from '@/config/routes';
import { signOutAction } from '@/features/auth/server/actions';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

const ITEMS = ['overview', 'users', 'letters', 'log'] as const;
type Item = (typeof ITEMS)[number];

function isCurrent(item: Item, pathname: string): boolean {
  const route = adminRoutes[item];
  return pathname === route || (item !== 'overview' && pathname.startsWith(`${route}/`));
}

/**
 * The panel's navigation, built like the desk's (DashNav) but on ink, so it is
 * never mistaken for it: a sidebar from the studio breakpoint up; below it, a
 * bar whose "Menyu" opens the same list.
 */
export function AdminNav() {
  const t = useTranslations('admin');
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const quiet =
    'flex min-h-11 w-full cursor-pointer items-center border-0 bg-transparent px-2.5 text-left font-sans text-[13px] text-ivory/80 no-underline hover:text-ivory hover:underline';

  const body = (onNavigate?: () => void) => (
    <>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {ITEMS.map((item) => {
          const current = isCurrent(item, pathname);
          return (
            <li key={item}>
              <Link
                href={adminRoutes[item]}
                aria-current={current ? 'page' : undefined}
                onClick={onNavigate}
                className={cn(
                  'flex min-h-11 items-center rounded-xs px-2.5 text-[14px] no-underline transition-colors duration-200',
                  current
                    ? 'bg-ivory font-medium text-burgundy hover:text-burgundy'
                    : 'text-ivory hover:bg-ivory/12 hover:text-ivory',
                )}
              >
                {t(`items.${item}`)}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto flex flex-col border-t border-ivory/20 pt-2">
        <Link href={routes.dashboard} onClick={onNavigate} className={quiet}>
          ← {t('toDesk')}
        </Link>
        <form action={signOutAction}>
          <button type="submit" className={quiet}>
            {t('signOut')}
          </button>
        </form>
      </div>
    </>
  );

  const mark = (
    <span className="inline-flex items-center gap-3">
      <Wordmark tone="dark" withDiamond={false} className="text-[26px]" />
      <span className="border-l border-ivory/30 pl-3 text-[12px] text-gold-soft">{t('badge')}</span>
    </span>
  );

  return (
    <>
      <nav
        aria-label={t('navLabel')}
        className="on-dark sticky top-0 hidden h-dvh flex-col gap-7 overflow-y-auto bg-ink px-[18px] pt-7 pb-4 text-ivory studio:flex"
      >
        <span className="px-2.5">{mark}</span>
        {body()}
      </nav>

      <div className="on-dark bg-ink text-ivory studio:hidden">
        <div className="flex min-h-16 items-center justify-between gap-4 gutter">
          {mark}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
            className="min-h-11 cursor-pointer border-0 bg-transparent px-2 font-sans text-[14px] font-medium text-gold-soft"
          >
            {open ? t('closeMenu') : t('menu')}
          </button>
        </div>
        <nav
          id={panelId}
          aria-label={t('navLabel')}
          hidden={!open}
          className="flex-col gap-4 gutter pt-2 pb-4 [&:not([hidden])]:flex"
        >
          {body(() => setOpen(false))}
        </nav>
      </div>
    </>
  );
}
