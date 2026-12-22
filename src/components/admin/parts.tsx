import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { DeskHeader, DeskPage } from '@/components/dashboard/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/** A page of the panel: the desk's frame and heading with the panel's eyebrow. */
export function AdminPageFrame({ title, children }: { title: ReactNode; children: ReactNode }) {
  const t = useTranslations('admin');
  return (
    <DeskPage>
      <DeskHeader eyebrow={t('badge')} title={title} />
      {children}
    </DeskPage>
  );
}

export function Panel({
  id,
  title,
  children,
  className,
}: {
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn('flex min-w-0 flex-col gap-4 border border-ink/14 bg-paper p-5', className)}
    >
      <h2 id={id} className="m-0 font-serif text-[26px] leading-[1.1] font-normal">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The desk's table look; on narrow screens it scrolls sideways inside its own frame. */
export function AdminTable({
  label,
  head,
  minWidth,
  children,
}: {
  label: string;
  head: { label: string; hidden?: boolean; end?: boolean }[];
  minWidth?: number;
  children: ReactNode;
}) {
  return (
    // `relative`: screen-reader-only text inside must not widen the page.
    // Focusable, so the keyboard can scroll it too.
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table aria-label={label} className="w-full border-collapse text-[14px]" style={{ minWidth }}>
        <thead>
          <tr>
            {head.map((h) => (
              <th
                key={h.label}
                scope="col"
                className={cn(
                  'border-b border-ink px-1.5 pb-2.5 text-[11px] font-medium tracking-[0.04em] text-gold-ink uppercase tablet:px-3 tablet:tracking-[0.12em]',
                  h.end ? 'text-right' : 'text-left',
                )}
              >
                {h.hidden ? <span className="sr-only">{h.label}</span> : h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function AdminRow({ children }: { children: ReactNode }) {
  return <tr className="border-b border-ink/12 align-middle">{children}</tr>;
}

export function AdminCell({
  children,
  end = false,
  className,
}: {
  children: ReactNode;
  end?: boolean;
  className?: string;
}) {
  return (
    <td className={cn('px-1.5 py-2.5 tablet:px-3', end && 'text-right tabular-nums', className)}>
      {children}
    </td>
  );
}

export function AdminPagination({
  pathname,
  query,
  page,
  pageCount,
}: {
  pathname: string;
  query: Record<string, string>;
  page: number;
  pageCount: number;
}) {
  const t = useTranslations('admin.pagination');
  if (pageCount <= 1) return null;
  const href = (n: number) => ({
    pathname,
    query: { ...query, ...(n > 1 ? { page: String(n) } : {}) },
  });
  const link = 'inline-flex min-h-11 items-center px-3 text-[14px] text-ink';
  return (
    <nav aria-label={t('label')} className="flex items-center justify-between gap-4">
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev" className={link}>
          ← {t('previous')}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-[13px] text-ink-muted">{t('page', { page, count: pageCount })}</span>
      {page < pageCount ? (
        <Link href={href(page + 1)} rel="next" className={link}>
          {t('next')} →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** Shown instead of a page while the database lacks the panel's migration. */
export function SetupNeeded({ title }: { title: string }) {
  const t = useTranslations('admin.setup');
  return (
    <AdminPageFrame title={title}>
      <EmptyState className="py-10" title={t('title')} body={t('body')} />
    </AdminPageFrame>
  );
}
