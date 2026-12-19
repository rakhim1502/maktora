'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { formatLetterDate } from '@/lib/utils/letter-date';
import { cn } from '@/lib/utils/cn';
import type { Locale } from '@/i18n/routing';
import { useCeremony, useRecipientNames } from './ceremony-context';
import { inkDelay, LetterPage } from './letter-doc';
import { usePlace } from './place';
import { primaryAction, Screen } from './screen';
import { useCeremonyServices } from './services';

const INK = 'animate-[c-ink_1.2s_ease-out_both]';

/**
 * C6 · The letter itself, page by page ("Amirdan · 4 dan 1"). The first time
 * a page is shown its lines appear one after another; turning back to it
 * shows it at once. "Aa" enlarges the text for the whole visit.
 */
export function MessageScreen() {
  const t = useTranslations('recipient');
  const locale = useLocale() as Locale;
  const { letter, next, back, largeText, setLargeText, firstVisit } = useCeremony();
  const services = useCeremonyServices();
  const names = useRecipientNames(letter);
  const place = usePlace(letter);
  const [page, setPage] = useState(0);
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set([0]));
  // Coming back to the words (from the photos, say) shows them at once.
  const [inkPage, setInkPage] = useState<number | null>(firstVisit ? 0 : null);
  const article = useRef<HTMLElement>(null);
  const turned = useRef(false);
  const readToEnd = useRef(false);

  const pages = letter.pages.length ? letter.pages : [{ type: 'doc' as const, content: [] }];
  const total = pages.length;
  const last = page === total - 1;
  const ink = inkPage === page;
  const date = formatLetterDate(new Date(letter.sealedAt), locale, letter.timeZone);

  useEffect(() => {
    article.current?.scrollTo({ top: 0 });
    if (turned.current) article.current?.focus({ preventScroll: true });
    if (page === total - 1 && !readToEnd.current) {
      readToEnd.current = true;
      services.event('read_to_end');
    }
  }, [page, total, services]);

  const turn = (to: number) => {
    turned.current = true;
    // A page's lines are inked the first time it is shown only.
    setInkPage(seen.has(to) ? null : to);
    setSeen((s) => new Set(s).add(to));
    setPage(to);
  };

  const serif = letter.fontStyle !== 'sans';
  const size = serif
    ? largeText
      ? 'text-[24px]'
      : 'text-[20px]'
    : largeText
      ? 'text-[20px]'
      : 'text-[17px]';
  const pageLabel = names.sender
    ? t('message.pageOf', { sender: names.sender, n: page + 1, total })
    : t('message.pageOfNoSender', { n: page + 1, total });
  const blocks = pages[page]!.content.length;

  return (
    <Screen ground="sheet">
      <div className="flex h-14 flex-none items-center justify-between border-b border-ink/10 pr-4 pl-6">
        <span className="text-[12px] text-ink-muted" aria-live="polite">
          {pageLabel}
        </span>
        <button
          type="button"
          onClick={() => setLargeText(!largeText)}
          aria-pressed={largeText}
          aria-label={t('message.largerText')}
          className="h-11 min-w-11 cursor-pointer border-0 bg-transparent font-serif text-[22px] text-ink"
        >
          A<span className="text-[15px]">a</span>
        </button>
      </div>

      <article
        ref={article}
        key={page}
        tabIndex={0}
        aria-label={
          names.sender
            ? t('message.articleLabel', { sender: names.sender })
            : t('message.articleLabelNoSender')
        }
        className={cn(
          'flex flex-1 flex-col gap-3.5 overflow-y-auto px-7 pt-6 pb-2 leading-normal break-words focus-visible:outline-offset-[-4px]',
          serif ? 'font-serif' : 'font-sans',
          size,
          !ink && 'animate-[c-slide_0.45s_var(--ease-paper)_both]',
        )}
      >
        {page === 0 ? (
          <>
            <span
              className={cn(
                'font-sans text-[11px] tracking-[0.18em] text-gold-ink uppercase',
                ink && INK,
              )}
              style={ink ? inkDelay(0) : undefined}
            >
              {place}, {date}
            </span>
            {names.recipient ? (
              <p
                className={cn('m-0 font-serif text-[32px] leading-[1.1] italic', ink && INK)}
                style={ink ? inkDelay(0) : undefined}
              >
                {names.recipient} —
              </p>
            ) : null}
          </>
        ) : null}
        <LetterPage doc={pages[page]!} ink={ink} />
        {last && letter.signature ? (
          <p
            className={cn(
              'm-0 mt-0.5 font-script text-[40px] leading-[1.1] text-burgundy',
              ink && INK,
            )}
            style={ink ? inkDelay(blocks + 1) : undefined}
          >
            {letter.signature}
          </p>
        ) : null}
      </article>

      <div
        className={cn(
          'flex flex-none items-center justify-between border-t border-ink/10 bg-paper px-6 pt-3.5 pb-[26px]',
          ink && page === 0 && 'animate-[c-ink_1.4s_ease-out_both]',
        )}
        style={ink && page === 0 ? inkDelay(blocks + 2) : undefined}
      >
        <button
          type="button"
          onClick={() => (page > 0 ? turn(page - 1) : back())}
          className="min-h-11 cursor-pointer border-0 bg-transparent px-0 font-sans text-[14px] text-ink underline underline-offset-4"
        >
          {t('message.back')}
        </button>
        <button
          type="button"
          onClick={() => (last ? next() : turn(page + 1))}
          className={cn(primaryAction(), 'px-[26px]')}
        >
          {last ? t('common.continue') : t('message.nextPage')}
        </button>
      </div>
    </Screen>
  );
}
