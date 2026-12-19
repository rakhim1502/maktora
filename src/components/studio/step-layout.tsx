'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { buttonClasses } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/**
 * A studio step's column (S01–S09): generous top padding, a Cormorant title
 * with its intro, the step's form, and the footer pinned to the bottom.
 */
export function StepBody({
  title,
  intro,
  children,
  footer,
  className,
}: {
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'box-border flex flex-1 flex-col gap-8 px-[clamp(20px,4cqi,72px)] pt-10 pb-10 tablet:pt-14',
        className,
      )}
    >
      <div className="flex max-w-[620px] flex-col gap-3.5">
        <h1 className="m-0 font-serif text-[40px] leading-none font-normal tablet:text-[56px]">
          {title}
        </h1>
        {intro ? <p className="m-0 text-[16px] leading-[1.65] text-ink-muted">{intro}</p> : null}
      </div>
      {children}
      {footer}
    </div>
  );
}

/**
 * Back and onward. Back is a quiet bordered button, disabled on the first
 * step; onward is the burgundy primary, named for where it goes
 * ("Qabul qiluvchiga o‘tish"), never just "Next".
 */
export function StepFooter({
  backHref,
  next,
}: {
  backHref: string | null;
  /** A link, or a custom control (S09's seal button). */
  next: { href: string; label: ReactNode; onNavigate?: () => void } | ReactNode;
}) {
  const t = useTranslations('studio.nav');
  const isLink = typeof next === 'object' && next !== null && 'href' in next;
  return (
    <div className="mt-auto flex flex-wrap items-center justify-between gap-4 border-t border-ink/14 pt-6">
      {backHref ? (
        <Link
          href={backHref}
          className={buttonClasses({ variant: 'neutral', size: 'lg', className: 'px-6' })}
        >
          {t('back')}
        </Link>
      ) : (
        <button
          type="button"
          disabled
          className={buttonClasses({ variant: 'neutral', size: 'lg', className: 'px-6' })}
        >
          {t('back')}
        </button>
      )}
      {isLink ? (
        <Link
          href={(next as { href: string }).href}
          onClick={(next as { onNavigate?: () => void }).onNavigate}
          className={buttonClasses({ size: 'lg' })}
        >
          {(next as { label: ReactNode }).label}
        </Link>
      ) : (
        (next as ReactNode)
      )}
    </div>
  );
}
