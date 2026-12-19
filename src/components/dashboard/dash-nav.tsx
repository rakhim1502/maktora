'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { dashboardRoutes, routes } from '@/config/routes';
import type { Entitlements } from '@/features/billing/entitlements';
import { signOutAction } from '@/features/auth/server/actions';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

type NavKey = keyof typeof dashboardRoutes;
const MAIN: NavKey[] = ['archive', 'all', 'drafts', 'scheduled', 'opened', 'analytics'];
const YOU: NavKey[] = ['account', 'privacy'];

export interface DashNavProps {
  name: string | null;
  email: string | null;
  plan: Entitlements['label'];
  /** Letters per list, shown beside the menu items (DashNav). */
  counts?: Partial<Record<NavKey, number>>;
}

const DETAIL = /^\/letters\/[0-9a-f-]{36}$/u;

/** Which item a path belongs to: the extra tabs sit under "Barcha xatlar", a letter under "Statistika". */
function activeKey(pathname: string): NavKey | null {
  const exact = (Object.keys(dashboardRoutes) as NavKey[]).find(
    (key) => dashboardRoutes[key] === pathname,
  );
  if (exact) return exact;
  if (pathname === '/letters/sealed' || pathname === '/letters/archived') return 'all';
  if (DETAIL.test(pathname)) return 'analytics';
  return null;
}

function NavItems({
  keys,
  counts,
  onNavigate,
}: {
  keys: NavKey[];
  counts?: DashNavProps['counts'];
  onNavigate?: () => void;
}) {
  const t = useTranslations('dashboard.items');
  const active = activeKey(usePathname());
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {keys.map((key) => {
        const current = active === key;
        return (
          <li key={key}>
            <Link
              href={dashboardRoutes[key]}
              aria-current={current ? 'page' : undefined}
              onClick={onNavigate}
              className={cn(
                'flex min-h-11 items-center gap-2.5 rounded-xs px-2.5 text-[14px] no-underline transition-colors duration-200',
                current
                  ? 'bg-ivory font-medium text-burgundy shadow-[0_1px_0_rgb(41_37_34/0.08)] hover:text-burgundy'
                  : 'text-ink hover:bg-ivory/70 hover:text-ink',
              )}
            >
              <span className="flex-1">{t(key)}</span>
              {counts?.[key] !== undefined ? (
                <span className="text-[12px] font-normal text-ink-muted">{counts[key]}</span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <span className="px-2.5 pb-2 text-[11px] tracking-[0.16em] text-gold-ink uppercase">
      {children}
    </span>
  );
}

function AccountCard({ name, email, plan }: DashNavProps) {
  const t = useTranslations('dashboard');
  const shown = name ?? email ?? '';
  return (
    <div className="mt-auto flex items-center gap-3 border-t border-ink/14 px-2.5 pt-3.5">
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-burgundy font-serif text-[19px] text-ivory italic"
      >
        {shown.trim().charAt(0).toUpperCase() || 'M'}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[14px] font-medium">{shown}</span>
        {plan ? <span className="text-[12px] text-ink-muted">{t(`plan.${plan}`)}</span> : null}
      </span>
      {/* Sign-out is not drawn in the design; it sits quietly with the account. */}
      <form action={signOutAction}>
        <button
          type="submit"
          className="min-h-11 cursor-pointer border-0 bg-transparent px-1 text-[12px] text-ink-muted underline-offset-2 hover:text-ink hover:underline"
        >
          {t('signOut')}
        </button>
      </form>
    </div>
  );
}

/**
 * The desk's navigation (DashNav): a sidebar from the studio breakpoint
 * (900px) up; below it, a top bar whose "Menyu" opens the same list.
 */
export function DashNav(props: DashNavProps) {
  const t = useTranslations('dashboard');
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const body = (onNavigate?: () => void) => (
    <>
      <Link
        href={routes.create}
        onClick={onNavigate}
        className="flex min-h-[46px] items-center justify-center gap-2 rounded-xs bg-burgundy text-[14px] font-medium tracking-[0.03em] text-ivory no-underline transition-colors duration-200 hover:bg-burgundy-hover hover:text-ivory"
      >
        <span aria-hidden className="text-[18px] font-light">
          +
        </span>
        {t('newLetter')}
      </Link>
      <div className="flex flex-col">
        <SectionLabel>{t('sections.letters')}</SectionLabel>
        <NavItems keys={MAIN} counts={props.counts} onNavigate={onNavigate} />
      </div>
      <div className="flex flex-col">
        <SectionLabel>{t('sections.you')}</SectionLabel>
        <NavItems keys={YOU} onNavigate={onNavigate} />
      </div>
      <AccountCard {...props} />
    </>
  );

  return (
    <>
      {/* Studio and up: the sidebar. */}
      <nav
        aria-label={t('navLabel')}
        className="sticky top-0 hidden h-dvh flex-col gap-[26px] overflow-y-auto border-r border-ink/14 bg-panel px-[18px] pt-7 pb-[22px] studio:flex"
      >
        <Link href={routes.home} className="px-2.5 no-underline" aria-label="Maktora">
          <Wordmark withDiamond={false} className="text-[28px]" />
        </Link>
        {body()}
      </nav>

      {/* Below the studio breakpoint: a bar with a disclosure menu. */}
      <div className="border-b border-ink/14 bg-panel studio:hidden">
        <div className="flex min-h-16 items-center justify-between gap-4 gutter">
          <Link
            href={routes.home}
            className="inline-flex min-h-11 items-center no-underline"
            aria-label="Maktora"
          >
            <Wordmark withDiamond={false} className="text-[24px]" />
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
            className="min-h-11 cursor-pointer border-0 bg-transparent px-2 text-[14px] font-medium text-burgundy"
          >
            {open ? t('closeMenu') : t('menu')}
          </button>
        </div>
        <nav
          id={panelId}
          aria-label={t('navLabel')}
          hidden={!open}
          className="flex-col gap-6 gutter pt-2 pb-6 [&:not([hidden])]:flex"
        >
          {body(() => setOpen(false))}
        </nav>
      </div>
    </>
  );
}
