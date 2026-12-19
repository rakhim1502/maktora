'use client';

import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

export interface NavLinkItem {
  href: string;
  label: string;
}

/**
 * Primary site links. The current page is marked with aria-current and drawn
 * in burgundy with its underline shown (SiteNav "active" style).
 *
 * On phones the four links spread across their row instead of using the 30px
 * desktop gap: at 390px they only just fit in DM Sans and not in the fallback
 * font, so the row used to wrap until the web font arrived (a 48px layout
 * shift). Spread, they fit on one line in either font down to 360px.
 */
export function NavLinks({ items }: { items: NavLinkItem[] }) {
  const pathname = usePathname();
  return (
    <ul className="m-0 flex list-none flex-wrap items-center justify-between gap-x-3 gap-y-1 p-0 text-[14px] tracking-[0.02em] tablet:justify-start tablet:gap-x-[30px]">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 items-center link-underline',
                active
                  ? 'font-medium text-burgundy hover:text-burgundy'
                  : 'text-ink hover:text-ink',
              )}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
