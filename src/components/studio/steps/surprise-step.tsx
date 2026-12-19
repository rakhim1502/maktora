'use client';

import { useTranslations } from 'next-intl';
import { Switch } from '@/components/ui';
import type { StudioSurprise } from '@/features/letters/model';
import { SURPRISE_CONTENT_MAX, SURPRISE_KINDS, SURPRISE_REVEALS } from '@/features/letters/schemas';
import { cn } from '@/lib/utils/cn';
import { useStudioNav } from '../studio-chrome';
import { StepFooter } from '../step-layout';
import { useStudio } from '../studio-provider';

const fieldLabel = 'text-[13px] font-medium';
const control =
  'min-h-12 rounded-xs border border-ink/35 bg-ivory px-3 font-sans text-[14px] text-ink focus-visible:border-burgundy';

type Kind = 'none' | StudioSurprise['kind'];

/** S06 · Oxiriga nimadir yashiring. One surprise per letter, or none. */
export function SurpriseStep() {
  const t = useTranslations('studio.surprise');
  const tNav = useTranslations('studio.nav');
  const { draft, setSurprise, limits, readOnly } = useStudio();
  const nav = useStudioNav();
  const surprise = draft.surprise;
  const kind: Kind = surprise?.kind ?? 'none';

  const update = (change: Partial<StudioSurprise>) => {
    if (!surprise) return;
    setSurprise({ ...surprise, ...change });
  };

  const pick = (next: Kind) => {
    if (next === 'none') {
      setSurprise(null);
      return;
    }
    setSurprise({
      kind: next,
      content: surprise?.content ?? '',
      reveal: surprise?.reveal ?? 'after_letter',
      revealAt: surprise?.revealAt ?? null,
      countdownTo: surprise?.countdownTo ?? null,
      confirmFirst: surprise?.confirmFirst ?? true,
    });
  };

  const contentLabel =
    kind === 'gift_code'
      ? t('codeLabel')
      : kind === 'countdown'
        ? t('countdownNoteLabel')
        : t('contentLabel');

  return (
    <div className="box-border flex flex-1 flex-col gap-5 px-[clamp(20px,3cqi,56px)] pt-8 pb-7">
      <div className="flex flex-col gap-2">
        <h1 className="m-0 font-serif text-[36px] leading-none font-normal tablet:text-[44px]">
          {t('title')}
        </h1>
        <p className="m-0 text-[15px] text-ink-muted">{t('intro')}</p>
      </div>

      <fieldset className="m-0 grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(230px,100%),1fr))] gap-2.5 border-0 p-0">
        <legend className="sr-only">{t('legend')}</legend>
        {(['none', ...SURPRISE_KINDS] as const).map((k) => {
          const locked = k === 'hidden_page' && limits !== null && !limits.hiddenPage;
          return (
            <label
              key={k}
              className={cn(
                'flex min-h-[76px] cursor-pointer items-start gap-3 rounded-xs border-b border-ink/14 px-3.5 py-3',
                'has-checked:border-transparent has-checked:bg-paper has-checked:shadow-[inset_0_0_0_1px_var(--color-burgundy)]',
                'has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-burgundy',
                'has-disabled:cursor-not-allowed has-disabled:opacity-60',
              )}
            >
              <input
                type="radio"
                name="surprise-kind"
                checked={kind === k}
                disabled={readOnly}
                onChange={() => pick(k)}
                className="mt-[3px] size-[18px] shrink-0 accent-burgundy"
              />
              <span className="flex flex-col gap-[3px]">
                <span className="font-serif text-[22px] leading-[1.1]">
                  {t(`kinds.${k}.label`)}
                </span>
                <span className="text-[12px] leading-[1.45] text-ink-muted">
                  {locked ? t('notIncluded') : t(`kinds.${k}.hint`)}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>

      {surprise ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-x-7 gap-y-[18px] border border-ink/16 bg-paper p-5">
          <div className="flex flex-col gap-2">
            <label htmlFor="surprise-content" className={fieldLabel}>
              {contentLabel}
            </label>
            <textarea
              id="surprise-content"
              value={surprise.content}
              maxLength={SURPRISE_CONTENT_MAX}
              disabled={readOnly}
              onChange={(e) => update({ content: e.target.value })}
              aria-describedby="surprise-left"
              className={cn(
                'min-h-24 resize-y rounded-xs border border-ink/35 bg-ivory px-3.5 py-3 text-[20px] text-ink',
                kind === 'gift_code' ? 'font-mono text-[17px]' : 'font-serif',
              )}
            />
            <span id="surprise-left" className="text-[12px] text-ink-muted" aria-live="polite">
              {t('left', { count: SURPRISE_CONTENT_MAX - surprise.content.length })}
            </span>
          </div>
          <div className="flex flex-col gap-[18px]">
            {kind === 'countdown' ? (
              <div className="flex flex-col gap-2">
                <label htmlFor="countdown-date" className={fieldLabel}>
                  {t('countdownLabel')}
                </label>
                <input
                  id="countdown-date"
                  type="date"
                  value={surprise.countdownTo ?? ''}
                  disabled={readOnly}
                  onChange={(e) => update({ countdownTo: e.target.value || null })}
                  className={control}
                />
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <label htmlFor="surprise-when" className={fieldLabel}>
                {t('whenLabel')}
              </label>
              <select
                id="surprise-when"
                value={surprise.reveal}
                disabled={readOnly}
                onChange={(e) => update({ reveal: e.target.value as StudioSurprise['reveal'] })}
                className={control}
              >
                {SURPRISE_REVEALS.map((r) => (
                  <option key={r} value={r}>
                    {t(`whens.${r}`)}
                  </option>
                ))}
              </select>
            </div>
            {surprise.reveal === 'at_time' ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-2">
                  <label htmlFor="surprise-date" className={fieldLabel}>
                    {t('revealDate')}
                  </label>
                  <input
                    id="surprise-date"
                    type="date"
                    value={surprise.revealAt?.date ?? ''}
                    disabled={readOnly}
                    onChange={(e) =>
                      update({
                        revealAt: e.target.value
                          ? { date: e.target.value, time: surprise.revealAt?.time ?? '09:00' }
                          : null,
                      })
                    }
                    className={control}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="surprise-time" className={fieldLabel}>
                    {t('revealTime')}
                  </label>
                  <input
                    id="surprise-time"
                    type="time"
                    value={surprise.revealAt?.time ?? ''}
                    disabled={readOnly || !surprise.revealAt}
                    onChange={(e) =>
                      surprise.revealAt && e.target.value
                        ? update({
                            revealAt: { date: surprise.revealAt.date, time: e.target.value },
                          })
                        : undefined
                    }
                    className={control}
                  />
                </div>
              </div>
            ) : null}
            <Switch
              checked={surprise.confirmFirst}
              onCheckedChange={(confirmFirst) => update({ confirmFirst })}
              label={t('confirm')}
              disabled={readOnly}
            />
          </div>
        </div>
      ) : null}

      <StepFooter
        backHref={nav.hrefFor('theme')}
        next={{ href: nav.hrefFor('privacy'), label: tNav('next.surprise') }}
      />
    </div>
  );
}
