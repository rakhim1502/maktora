'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { LINER_COLORS, PAPER_COLORS, WAX_COLORS } from '@/components/envelope/tokens';
import { SwatchGroup } from '@/components/ui';
import {
  OPENING_STYLES,
  getActiveTemplates,
  type OpeningStyle,
  type TemplateSlug,
} from '@/features/templates/catalog';
import {
  LINER_KEYS,
  PAPER_KEYS,
  WAX_COLOR_KEYS,
  monogramSchema,
  resolveTheme,
  templateBySlug,
  type ThemeOverrides,
} from '@/features/letters/theme';
import { cn } from '@/lib/utils/cn';
import { useStudioNav } from '../studio-chrome';
import { StepFooter } from '../step-layout';
import { useStudio } from '../studio-provider';

const fieldLabel = 'text-[13px] font-medium';
const control =
  'min-h-[52px] rounded-xs border border-ink/35 bg-paper px-4 font-sans text-[15px] text-ink focus-visible:border-burgundy';

/**
 * S05 · Qog‘oz, qoplama va mum. The base template (switchable, an addition
 * to the design: the design reaches S05 with the template already chosen
 * from the collection), then the envelope paper, liner, wax, the seal's
 * letters and how the envelope opens. Every choice shows in the preview.
 */
export function ThemeStep() {
  const t = useTranslations('studio.theme');
  const tNav = useTranslations('studio.nav');
  const tItems = useTranslations('templates.items');
  const tWax = useTranslations('templates.detail.wax');
  const { draft, edit, limits, readOnly } = useStudio();
  const nav = useStudioNav();
  const [baseOpen, setBaseOpen] = useState(false);
  const [applied, setApplied] = useState('');
  const theme = resolveTheme(draft.templateSlug, draft.theme, draft.recipientName);
  const base = templateBySlug(draft.templateSlug);
  const [monogram, setMonogram] = useState(draft.theme.monogram ?? '');

  const setTheme = (change: Partial<ThemeOverrides>) =>
    edit({ theme: { ...draft.theme, ...change } });

  return (
    <div className="box-border flex flex-1 flex-col gap-[22px] px-[clamp(20px,3cqi,56px)] pt-8 pb-7">
      <div className="flex flex-col gap-2">
        <h1 className="m-0 font-serif text-[36px] leading-none font-normal tablet:text-[44px]">
          {t('title')}
        </h1>
        <p className="m-0 text-[15px] text-ink-muted">
          {t.rich('base', {
            name: tItems(`${base.slug as TemplateSlug}.name`),
            strong: (chunks) => <strong className="font-medium text-ink">{chunks}</strong>,
          })}{' '}
          {!readOnly ? (
            <button
              type="button"
              aria-expanded={baseOpen}
              aria-controls="base-templates"
              onClick={() => setBaseOpen((o) => !o)}
              className="min-h-11 cursor-pointer border-0 bg-transparent p-0 font-sans text-[14px] font-medium text-burgundy underline underline-offset-4"
            >
              {t('changeBase')}
            </button>
          ) : null}
        </p>
        <p className="sr-only" aria-live="polite">
          {applied}
        </p>
      </div>

      {baseOpen ? (
        <fieldset id="base-templates" className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className={cn(fieldLabel, 'mb-2')}>{t('baseLegend')}</legend>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-2">
            {getActiveTemplates().map((template) => {
              const locked = template.tier === 'atelier' && !limits?.atelierTemplates;
              return (
                <label
                  key={template.slug}
                  className={cn(
                    'flex min-h-14 cursor-pointer items-center gap-3 rounded-xs border border-ink/20 px-3 py-2',
                    'has-checked:border-burgundy has-checked:bg-paper has-checked:shadow-[inset_0_0_0_1px_var(--color-burgundy)]',
                    'has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-burgundy',
                  )}
                >
                  <input
                    type="radio"
                    name="base-template"
                    checked={draft.templateSlug === template.slug}
                    onChange={() => {
                      // A new base brings its own paper, liner, wax and opening; the letters stay.
                      edit({
                        templateSlug: template.slug,
                        theme: draft.theme.monogram ? { monogram: draft.theme.monogram } : {},
                      });
                      setApplied(
                        t('baseApplied', { name: tItems(`${template.slug as TemplateSlug}.name`) }),
                      );
                    }}
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className="h-8 w-11 shrink-0 border border-ink/20"
                    style={{ backgroundColor: template.theme.paper }}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-serif text-[19px] leading-tight">
                      {tItems(`${template.slug as TemplateSlug}.name`)}
                    </span>
                    {template.tier === 'atelier' ? (
                      <span
                        className={cn(
                          'text-[11px] tracking-[0.12em] uppercase',
                          locked ? 'text-ink-muted' : 'text-gold-ink',
                        )}
                      >
                        {t('atelier')}
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className={cn(fieldLabel, 'mb-3')}>{t('paper')}</legend>
        <div className="flex flex-wrap gap-[18px]">
          {PAPER_KEYS.map((key) => (
            <label key={key} className="group flex cursor-pointer flex-col items-start gap-2">
              <input
                type="radio"
                name="paper"
                className="peer sr-only"
                checked={theme.paper === key}
                disabled={readOnly}
                onChange={() => setTheme({ paper: key })}
              />
              <span
                aria-hidden
                className="block h-[62px] w-[92px] border border-ink/20 grain peer-checked:shadow-[0_0_0_2px_var(--color-ivory),0_0_0_4px_var(--color-burgundy)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-6 peer-focus-visible:outline-burgundy"
                style={{ backgroundColor: PAPER_COLORS[key] }}
              />
              <span className="text-[13px] text-ink">{t(`papers.${key}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-x-8 gap-y-[22px]">
        <SwatchGroup
          name="liner"
          legend={
            <span className={cn(fieldLabel, 'tracking-normal text-ink normal-case')}>
              {t('liner')}
            </span>
          }
          value={theme.liner}
          onValueChange={(liner) => !readOnly && setTheme({ liner })}
          options={LINER_KEYS.map((key) => ({
            value: key,
            label: t(`liners.${key}`),
            color: LINER_COLORS[key],
          }))}
        />
        <SwatchGroup
          name="wax"
          legend={
            <span className={cn(fieldLabel, 'tracking-normal text-ink normal-case')}>
              {t('wax')} · <span className="font-normal text-ink-muted">{tWax(theme.wax)}</span>
            </span>
          }
          value={theme.wax}
          onValueChange={(wax) => !readOnly && setTheme({ wax })}
          options={WAX_COLOR_KEYS.map((key) => ({
            value: key,
            label: tWax(key),
            color: WAX_COLORS[key],
          }))}
        />
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-x-8 gap-y-[22px]">
        <div className="flex flex-col gap-2">
          <label htmlFor="monogram" className={fieldLabel}>
            {t('monogram')}
          </label>
          <input
            id="monogram"
            type="text"
            value={monogram}
            placeholder={theme.monogram}
            maxLength={2}
            autoComplete="off"
            disabled={readOnly}
            aria-describedby="monogram-hint"
            onChange={(e) => {
              const value = e.target.value.toLocaleUpperCase().slice(0, 2);
              setMonogram(value);
              if (!value) {
                const { monogram: _removed, ...rest } = draft.theme;
                edit({ theme: rest });
                return;
              }
              const parsed = monogramSchema.safeParse(value);
              if (parsed.success) setTheme({ monogram: parsed.data });
            }}
            className={cn(control, 'w-[120px] font-serif text-[24px] italic')}
          />
          <span id="monogram-hint" className="text-[12px] text-ink-muted">
            {t('monogramHint')}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="opening" className={fieldLabel}>
            {t('opening')}
          </label>
          <select
            id="opening"
            value={theme.opening}
            disabled={readOnly}
            onChange={(e) => setTheme({ opening: e.target.value as OpeningStyle })}
            className={control}
          >
            {OPENING_STYLES.map((style) => (
              <option key={style} value={style}>
                {t(`openings.${style}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <StepFooter
        backHref={nav.hrefFor('media')}
        next={{ href: nav.hrefFor('surprise'), label: tNav('next.theme') }}
      />
    </div>
  );
}
