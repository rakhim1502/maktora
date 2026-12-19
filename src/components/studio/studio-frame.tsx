'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { routes } from '@/config/routes';
import { STEP_COUNT, STUDIO_STEPS, stepNumber, type StudioStep } from '@/features/letters/steps';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/**
 * The studio's frame (S01–S09): a header with the step and a hairline
 * progress bar, the step rail (StudioRail, from 900px), the step itself, and
 * the live preview (LivePreview), which sits beside the form on wide screens
 * and after it on narrower ones (E5). Presentational: the connected version
 * is StudioChrome; the unsaved "new letter" page uses it directly.
 */
export interface StudioFrameProps {
  step: StudioStep;
  /** "Leylaga xat" / "Yangi xat". */
  title: string;
  status: ReactNode;
  /** Link for a rail step, or null while the draft does not exist yet. */
  hrefFor: (step: StudioStep) => string | null;
  /** Header "Chiqish" and rail "Saqlash va chiqish". */
  exit: ReactNode;
  railExit: ReactNode;
  preview?: ReactNode;
  /** S08 draws its own dark stage, edge to edge. */
  dark?: boolean;
  children: ReactNode;
}

export function StudioFrame({
  step,
  title,
  status,
  hrefFor,
  exit,
  railExit,
  preview,
  dark,
  children,
}: StudioFrameProps) {
  const t = useTranslations('studio');
  const tBrand = useTranslations('brand');
  const n = stepNumber(step);

  return (
    <div className="@container flex min-h-dvh flex-col bg-ivory grain text-ink">
      <header className="flex min-h-16 items-center justify-between gap-4 border-b border-ink/14 px-4 tablet:gap-6 tablet:px-7">
        <Link
          href={routes.home}
          aria-label={tBrand('homeLabel')}
          className="inline-flex min-h-11 items-center text-ink no-underline hover:text-ink"
        >
          <Wordmark withDiamond={false} className="text-[22px] tablet:text-[26px]" />
        </Link>
        <div className="flex max-w-[420px] min-w-0 flex-1 flex-col gap-1.5">
          <span className="truncate text-center text-[12px] text-ink-muted">
            {t('stepOf', { n, label: t(`steps.${step}`) })}
          </span>
          <div
            role="progressbar"
            aria-label={t('progressLabel')}
            aria-valuemin={0}
            aria-valuemax={STEP_COUNT}
            aria-valuenow={n}
            className="h-0.5 bg-ink/12"
          >
            <div
              className="h-full bg-burgundy transition-[width] duration-500 ease-paper"
              style={{ width: `${(n / STEP_COUNT) * 100}%` }}
            />
          </div>
        </div>
        {exit}
      </header>

      <div className="flex flex-1 flex-wrap items-stretch">
        <div className="hidden studio:flex studio:flex-[0_0_260px]">
          <StudioRail step={step} title={title} status={status} hrefFor={hrefFor} exit={railExit} />
        </div>
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            'flex min-w-0 flex-[999_1_520px] flex-col outline-none',
            dark && 'bg-ink grain text-ivory',
          )}
        >
          {/* Below 900px the rail is hidden; its save status moves here. */}
          <div className="border-b border-ink/10 px-6 py-2.5 studio:hidden" aria-hidden={false}>
            {status}
          </div>
          {children}
        </main>
        {preview ? (
          <div className="mx-auto flex w-full max-w-[480px] flex-[1_1_400px] @min-[1180px]:mx-0">
            {preview}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function StudioRail({
  step,
  title,
  status,
  hrefFor,
  exit,
}: {
  step: StudioStep;
  title: string;
  status: ReactNode;
  hrefFor: (step: StudioStep) => string | null;
  exit: ReactNode;
}) {
  const t = useTranslations('studio');
  const current = stepNumber(step);
  return (
    <nav
      aria-label={t('rail.label')}
      className="sticky top-0 flex max-h-dvh min-h-[640px] w-full flex-col gap-7 border-r border-ink/14 bg-panel px-6 pt-8 pb-7"
    >
      <div className="flex flex-col gap-1.5">
        <span className="eyebrow">{t('rail.draft')}</span>
        <span className="font-serif text-[26px] leading-[1.1] break-words">{title}</span>
      </div>
      <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
        {STUDIO_STEPS.map((s, i) => {
          const n = i + 1;
          const isCurrent = n === current;
          const done = n < current;
          const href = hrefFor(s);
          const inner = (
            <>
              <span
                className={cn(
                  'w-[22px] font-serif text-[17px]',
                  isCurrent ? 'text-burgundy' : 'text-gold-ink',
                )}
              >
                {String(n).padStart(2, '0')}
              </span>
              <span className="flex-1">{t(`steps.${s}`)}</span>
              {done ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  role="img"
                  aria-label={t('rail.done')}
                >
                  <path d="M2 7.5 L5.5 11 L12 3.5" fill="none" stroke="#6E5836" strokeWidth="1.6" />
                </svg>
              ) : null}
            </>
          );
          const classes = cn(
            'flex min-h-11 items-center gap-3.5 rounded-xs px-3 text-[14px] no-underline',
            isCurrent
              ? 'bg-ivory font-medium text-burgundy shadow-[0_1px_0_rgb(41_37_34/0.08)] hover:text-burgundy'
              : done
                ? 'text-ink hover:bg-ivory/70 hover:text-ink'
                : 'text-ink-muted hover:bg-ivory/70 hover:text-ink',
          );
          return (
            <li key={s}>
              {href ? (
                <Link href={href} aria-current={isCurrent ? 'step' : undefined} className={classes}>
                  {inner}
                </Link>
              ) : (
                <span aria-current={isCurrent ? 'step' : undefined} className={classes}>
                  {inner}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <div className="mt-auto flex flex-col gap-3.5 border-t border-ink/14 pt-5">
        {status}
        {exit}
      </div>
    </nav>
  );
}
