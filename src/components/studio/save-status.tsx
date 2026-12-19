'use client';

import { useTranslations } from 'next-intl';
import { routes } from '@/config/routes';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { useStudio, type SaveState } from './studio-provider';

const DOT: Record<SaveState, string> = {
  clean: 'bg-ink/30',
  pending: 'bg-gold',
  saving: 'bg-gold animate-pulse motion-reduce:animate-none',
  saved: 'bg-success',
  retrying: 'bg-warning-line',
  failed: 'bg-error',
  conflict: 'bg-error',
  frozen: 'bg-ink/40',
  session: 'bg-error',
};

/**
 * The rail's "Saqlandi · hozirgina" line, with the action each failure
 * needs. A polite live region: screen readers hear saves without being
 * interrupted on every keystroke.
 */
export function SaveStatus({ className }: { className?: string }) {
  const t = useTranslations('studio.save');
  const { saveState, retry, readOnly, restored } = useStudio();
  const state: SaveState = readOnly && saveState !== 'frozen' ? 'frozen' : saveState;

  const text = {
    clean: restored ? t('restored') : t('notYet'),
    pending: t('notYet'),
    saving: t('saving'),
    saved: t('saved'),
    retrying: t('retrying'),
    failed: t('failed'),
    conflict: t('conflict'),
    frozen: t('frozen'),
    session: t('session'),
  }[state];

  return (
    <div className={cn('flex flex-col gap-1.5 text-[13px]', className)} data-save-state={state}>
      <p role="status" aria-live="polite" className="m-0 flex items-start gap-2 text-ink-muted">
        <span aria-hidden className={cn('mt-[7px] size-1.5 shrink-0 rounded-full', DOT[state])} />
        <span>{text}</span>
      </p>
      {state === 'failed' || state === 'retrying' ? (
        <button
          type="button"
          onClick={retry}
          className="min-h-11 self-start border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-burgundy underline underline-offset-4"
        >
          {t('retry')}
        </button>
      ) : null}
      {state === 'conflict' ? (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-11 self-start border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-burgundy underline underline-offset-4"
        >
          {t('reload')}
        </button>
      ) : null}
      {state === 'session' ? (
        <Link
          href={routes.login}
          className="flex min-h-11 items-center self-start text-[13px] font-medium text-burgundy"
        >
          {t('signIn')}
        </Link>
      ) : null}
    </div>
  );
}
