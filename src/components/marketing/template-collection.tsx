'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { WaxSeal } from '@/components/envelope';
import { TemplateCard } from '@/components/marketing/template-card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import {
  getActiveTemplates,
  type TemplateOccasion,
  type TemplateSlug,
} from '@/features/templates/catalog';
import { cn } from '@/lib/utils/cn';

/**
 * The filter chips follow A3's order. "Kechirim" and "Shunchaki" are not
 * offered as chips in the design; their templates appear under "Hammasi".
 */
const FILTERS: ReadonlyArray<TemplateOccasion> = [
  'anniversary',
  'birthday',
  'distance',
  'thanks',
  'arrival',
  'proposal',
];

type Filter = 'all' | TemplateOccasion;
type Sort = 'newest' | 'alpha';

/** Staggered drop of the design's grid, by column position (tablet and up). */
const OFFSETS = ['', 'tablet:mt-12', 'tablet:mt-4', 'tablet:mt-16'];

/**
 * A3 grid: filter by occasion, sort, and an empty state when an occasion has
 * no template yet. "Ko‘p ochilganlar" (most opened) is left out until real
 * opening counts exist (Phase 6), so the sort never shows invented data.
 */
export function TemplateCollection() {
  const t = useTranslations('templates');
  const tItems = useTranslations('templates.items');
  const tOccasions = useTranslations('occasions');
  const locale = useLocale();
  const sortId = useId();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('newest');

  const items = useMemo(() => {
    const all = getActiveTemplates().map((template) => ({
      ...template,
      name: tItems(`${template.slug as TemplateSlug}.name`),
    }));
    const filtered =
      filter === 'all' ? all : all.filter((template) => template.occasions.includes(filter));
    if (sort === 'alpha') {
      const collator = new Intl.Collator(locale);
      return [...filtered].sort((a, b) => collator.compare(a.name, b.name));
    }
    return filtered;
  }, [filter, sort, locale, tItems]);

  return (
    <section className="mx-auto max-w-[1280px] gutter pt-[clamp(48px,6vw,72px)] pb-[clamp(80px,9vw,120px)]">
      <div className="mb-14 flex flex-wrap items-center justify-between gap-5 border-b border-ink/16 pb-6">
        <div role="group" aria-label={t('filterLabel')} className="flex flex-wrap gap-2.5">
          {(['all', ...FILTERS] as const).map((id) => (
            <Chip key={id} variant="filter" pressed={filter === id} onClick={() => setFilter(id)}>
              {id === 'all' ? t('filterAll') : tOccasions(id)}
            </Chip>
          ))}
        </div>
        <div className="flex items-center gap-3 text-[14px] text-ink-muted">
          <label htmlFor={sortId}>{t('sortLabel')}</label>
          <select
            id={sortId}
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
            className="min-h-11 rounded-xs border border-ink/30 bg-paper pr-9 pl-3.5 font-sans text-[16px] text-ink tablet:text-[14px]"
          >
            <option value="newest">{t('sortNewest')}</option>
            <option value="alpha">{t('sortAlpha')}</option>
          </select>
        </div>
      </div>

      <p role="status" className="sr-only">
        {t('resultCount', { count: items.length })}
      </p>

      {items.length > 0 ? (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(250px,100%),1fr))] items-start gap-x-10 gap-y-16 p-0">
          {items.map((template, index) => (
            <li key={template.slug} className={cn(OFFSETS[index % OFFSETS.length])}>
              <TemplateCard
                slug={template.slug}
                theme={template.theme}
                name={template.name}
                tags={tItems(`${template.slug as TemplateSlug}.tags`)}
                tier={t(`tier.${template.tier}`)}
                note={tItems(`${template.slug as TemplateSlug}.note`)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-5 border border-dashed border-ink/30 px-5 py-[72px] text-center">
          <div className="w-16">
            <WaxSeal color="#B49A70" monogram="?" />
          </div>
          <h2 className="m-0 font-serif text-[clamp(30px,3vw,36px)] font-normal">
            {filter === 'proposal' ? t('empty.proposalTitle') : t('empty.title')}
          </h2>
          <p className="m-0 max-w-[420px] text-[15px] leading-[1.7] text-ink-muted">
            {filter === 'proposal' ? t('empty.proposalBody') : t('empty.body')}
          </p>
          <Button onClick={() => setFilter('all')}>{t('empty.showAll')}</Button>
        </div>
      )}
    </section>
  );
}
