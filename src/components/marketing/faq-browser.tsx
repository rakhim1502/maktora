'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { controlClasses } from '@/components/ui/field';
import { matchesQuery } from '@/features/faq/search';
import { cn } from '@/lib/utils/cn';

export interface FaqTopic {
  id: string;
  title: string;
  items: ReadonlyArray<{ id: string; q: string; a: string }>;
}

/**
 * A6 — searchable questions grouped by topic, with a topic index. Text is
 * translated on the server and passed in; this island only filters and
 * tracks which topic is on screen.
 */
export function FaqBrowser({
  topics,
  canContact,
}: {
  topics: ReadonlyArray<FaqTopic>;
  /** Whether the contact band exists, so "write to the atelier" can be offered. */
  canContact: boolean;
}) {
  const t = useTranslations('faq');
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [activeTopic, setActiveTopic] = useState(topics[0]?.id ?? '');
  const searching = query.trim().length > 0;

  const visible = useMemo(
    () =>
      topics
        .map((topic) => ({
          ...topic,
          items: topic.items.filter((item) => matchesQuery(item, query)),
        }))
        .filter((topic) => topic.items.length > 0),
    [topics, query],
  );
  const count = visible.reduce((sum, topic) => sum + topic.items.length, 0);

  // Highlight the topic currently being read in the index.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries.find((entry) => entry.isIntersecting);
        if (first) setActiveTopic(first.target.id);
      },
      { rootMargin: '-20% 0px -60% 0px' },
    );
    for (const topic of visible) {
      const element = document.getElementById(topic.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [visible]);

  return (
    <>
      <div className="mx-auto grid max-w-[1280px] grid-cols-[repeat(auto-fit,minmax(min(440px,100%),1fr))] items-end gap-12 gutter pt-[clamp(64px,8vw,96px)] pb-[clamp(48px,6vw,72px)]">
        <div className="flex flex-col gap-[22px]">
          <span className="text-[12px] tracking-[0.18em] text-gold-ink uppercase">
            {t('eyebrow')}
          </span>
          <h1 className="m-0 font-serif text-[clamp(52px,6vw,92px)] leading-[0.96] font-normal">
            {t.rich('title', {
              em: (c) => <em className="text-burgundy">{c}</em>,
              br: () => <br />,
            })}
          </h1>
        </div>
        <div className="flex flex-col gap-2.5" role="search">
          <label htmlFor={searchId} className="text-small font-medium">
            {t('searchLabel')}
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('searchPlaceholder')}
            autoComplete="off"
            className={cn(controlClasses, 'min-h-[52px]')}
          />
        </div>
      </div>

      <section className="mx-auto flex max-w-[1280px] flex-wrap gap-x-20 gap-y-12 gutter pb-[clamp(80px,9vw,112px)]">
        <nav aria-label={t('topicsLabel')} className="flex-[1_1_220px]">
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px] desktop:sticky desktop:top-6">
            {topics.map((topic) => {
              const hidden = !visible.some((v) => v.id === topic.id);
              const active = !hidden && activeTopic === topic.id;
              return (
                <li key={topic.id} hidden={hidden}>
                  <a
                    href={`#${topic.id}`}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'flex min-h-11 items-center no-underline',
                      active ? 'font-medium text-burgundy' : 'text-ink hover:text-burgundy',
                    )}
                  >
                    {topic.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-14">
          <p role="status" className={cn('m-0 text-small text-ink-muted', !searching && 'sr-only')}>
            {searching ? t('results', { count }) : ''}
          </p>

          {visible.map((topic) => (
            <div key={topic.id} id={topic.id} className="flex scroll-mt-6 flex-col">
              <h2 className="m-0 mb-4 text-[12px] font-medium tracking-[0.18em] text-gold-ink uppercase">
                {topic.title}
              </h2>
              {topic.items.map((item, index) => (
                <details
                  // Remount when a search starts or ends so matches open themselves.
                  key={`${item.id}-${searching ? 'search' : 'browse'}`}
                  open={searching || (topic.id === topics[0]?.id && index === 0)}
                  className={cn(
                    'group border-b border-ink/16',
                    index === 0 && 'border-t border-t-ink',
                  )}
                >
                  <summary className="flex min-h-[72px] cursor-pointer list-none items-center justify-between gap-6 py-3 [&::-webkit-details-marker]:hidden">
                    <span className="font-serif text-[clamp(22px,2.4vw,28px)] leading-[1.2] transition-colors duration-200 group-hover:text-burgundy">
                      {item.q}
                    </span>
                    <span
                      aria-hidden
                      className="text-[26px] font-light text-burgundy transition-transform duration-300 ease-paper group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <p className="m-0 mb-6 max-w-[640px] text-[16px] leading-[1.75] text-ink-soft">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          ))}

          {count === 0 ? (
            <div className="flex flex-col items-start gap-4 border border-dashed border-ink/30 p-8">
              <p className="m-0 font-serif text-[28px]">{t('noResultsTitle')}</p>
              <p className="m-0 text-[15px] text-ink-muted">
                {canContact ? t('noResultsBody') : t('noResultsBodyNoContact')}
              </p>
              <Button variant="neutral" onClick={() => setQuery('')}>
                {t('clearSearch')}
              </Button>
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}
