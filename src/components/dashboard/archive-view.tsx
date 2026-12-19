import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { richText } from '@/components/marketing/primitives';
import { Envelope } from '@/components/envelope';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/empty-state';
import { dashboardRoutes, letterDetailRoute, routes } from '@/config/routes';
import type { ArchiveOverview, LetterListItem, RecentEvent } from '@/features/dashboard/model';
import { cityForZone, zoneFallbackName } from '@/features/letters/zones';
import { STEP_COUNT, stepAt, studioPath } from '@/features/letters/steps';
import { getPathname, Link } from '@/i18n/navigation';
import { dayPart, deskDate } from '@/lib/utils/time';
import { useLetterWords } from './format';
import { useStatusText } from './letter-status';

/** D1 · Arxiv: the desk's front page, from data loaded on the server (or the dev fixture). */
export interface ArchiveData {
  overview: ArchiveOverview;
  name: string | null;
  now: Date;
  timeZone: string;
}

export function ArchiveView({ overview, name, now, timeZone }: ArchiveData) {
  const t = useTranslations('dashboard');
  const words = useLetterWords();
  const part = dayPart(now, timeZone);
  const first = name?.split(' ')[0];
  const searchAction = getPathname({ href: dashboardRoutes.all, locale: words.locale });

  return (
    <div className="flex flex-col gap-9 px-[clamp(20px,3.5vw,56px)] pt-9 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2">
          <span className="text-[12px] tracking-[0.16em] text-gold-ink uppercase">
            {deskDate(now, words.locale, timeZone)}
          </span>
          <h1 className="m-0 font-serif text-[clamp(40px,5vw,52px)] leading-none font-normal">
            {first
              ? t.rich('greeting', { part, name: first, ...richText('light') })
              : t('greetingAnonymous', { part })}
          </h1>
        </div>
        {overview.total > 0 ? (
          <form role="search" method="get" action={searchAction} className="flex flex-col gap-1.5">
            <label htmlFor="archive-search" className="text-[12px] text-ink-muted">
              {t('search.archiveLabel')}
            </label>
            <input
              id="archive-search"
              type="search"
              name="q"
              maxLength={60}
              placeholder={t('search.archivePlaceholder')}
              className="min-h-11 w-[min(300px,100%)] rounded-xs border border-ink/30 bg-paper px-3 text-[14px]"
            />
          </form>
        ) : null}
      </header>

      {overview.total === 0 ? (
        <EmptyState
          className="py-12"
          title={t('empty.title')}
          body={
            <>
              {t('empty.body')} {t('empty.note')}
            </>
          }
          action={
            <ButtonLink href={routes.create} size="lg">
              {t('empty.cta')}
            </ButtonLink>
          }
        />
      ) : (
        <>
          <div className="grid gap-7 tablet:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            {overview.next ? <NextOpening item={overview.next} now={now} /> : null}
            <RecentEvents events={overview.recent} now={now} timeZone={timeZone} />
          </div>
          {overview.waitingDraft ? <WaitingDraft item={overview.waitingDraft} /> : null}
          <Shelf items={overview.shelf} now={now} timeZone={timeZone} />
        </>
      )}
    </div>
  );
}

/** "Navbatdagi ochilish": the soonest scheduled letter, with its countdown. */
function NextOpening({ item, now }: { item: LetterListItem; now: Date }) {
  const words = useLetterWords();
  const { t } = words;
  const tCities = useTranslations('studio.cities');
  const city = cityForZone(item.revealTimeZone);
  const place = city ? tCities(city) : zoneFallbackName(item.revealTimeZone);
  const title = words.title(item);
  return (
    <section
      aria-labelledby="next-opening"
      className="on-dark flex flex-wrap items-center gap-6 rounded-xs bg-burgundy p-[clamp(20px,3vw,32px)] text-ivory"
    >
      <div className="w-[min(200px,40%)] min-w-[140px]">
        <Envelope
          paper={item.look.paper}
          liner={item.look.liner}
          sealColor={item.look.seal}
          monogram={item.look.monogram}
          label={null}
        />
      </div>
      <div className="flex min-w-[200px] flex-1 flex-col gap-2">
        <span id="next-opening" className="text-[12px] tracking-[0.16em] text-gold-soft uppercase">
          {t('archive.next.label')}
        </span>
        <span className="font-serif text-[clamp(30px,3.4vw,40px)] leading-none">
          {words.until(item.scheduledAt!, now)}
        </span>
        <span className="text-[15px]">
          {item.recipientName
            ? t('archive.next.to', { title, name: words.toInline(item.recipientName) })
            : t('archive.next.toNoName', { title })}
        </span>
        <span className="text-[13px] text-ivory/80">
          {t('archive.next.when', {
            date: words.date(item.scheduledAt!, item.revealTimeZone, {
              weekday: 'long',
              time: true,
            }),
            place,
          })}
        </span>
        <div className="mt-1 flex flex-wrap gap-x-5">
          <Link
            href={studioPath(item.id, 'preview')}
            className="inline-flex min-h-11 items-center text-[14px] text-ivory underline underline-offset-4 hover:text-gold-soft"
          >
            {t('archive.next.preview')}
          </Link>
          <Link
            href={studioPath(item.id, 'letter')}
            className="inline-flex min-h-11 items-center text-[14px] text-ivory underline underline-offset-4 hover:text-gold-soft"
          >
            {t('archive.next.edit')}
          </Link>
        </div>
      </div>
    </section>
  );
}

/** "So‘nggi voqealar": openings, written replies and email deliveries. */
function RecentEvents({
  events,
  now,
  timeZone,
}: {
  events: RecentEvent[];
  now: Date;
  timeZone: string;
}) {
  const words = useLetterWords();
  const { t } = words;
  const tReactions = useTranslations('recipient.signature.reactions');
  const reaction = (key: string) =>
    tReactions.has(key as 'smiling') ? tReactions(key as 'smiling') : key;
  const bold = { b: (chunks: ReactNode) => <strong className="font-medium">{chunks}</strong> };

  return (
    <section aria-labelledby="lately" className="flex flex-col gap-4">
      <h2 id="lately" className="m-0 font-serif text-[28px] leading-none font-normal">
        {t('archive.recent.title')}
      </h2>
      {events.length === 0 ? (
        <p className="m-0 text-[14px] text-ink-muted">{t('archive.recent.empty')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {events.map((event) => {
            const name = event.recipientName ?? t('archive.recent.someone');
            const title = event.title ?? t('untitled');
            const link = (
              <Link
                href={letterDetailRoute(event.letterId)}
                className="font-serif text-[17px] text-ink underline-offset-4 hover:text-burgundy"
              >
                {title}
              </Link>
            );
            return (
              <li
                key={`${event.kind}-${event.letterId}-${event.at}`}
                className="flex gap-3.5 border-b border-ink/12 py-3.5"
              >
                <span
                  aria-hidden
                  className="flex size-9 flex-none items-center justify-center rounded-full bg-linen font-serif text-[16px] text-burgundy italic"
                >
                  {name.trim().charAt(0).toUpperCase()}
                </span>
                <div className="flex min-w-0 flex-col gap-1 text-[14px]">
                  {event.kind === 'opened' ? (
                    <p className="m-0">
                      {t.rich('archive.recent.opened', { name, ...bold })} {link}
                    </p>
                  ) : event.kind === 'replied' ? (
                    <p className="m-0">
                      {t.rich('archive.recent.replied', { name, ...bold })} {link}
                      {event.message ? (
                        <span className="mt-1 block font-serif text-[16px] [overflow-wrap:anywhere] italic">
                          «{event.message}»
                        </span>
                      ) : null}
                    </p>
                  ) : (
                    <p className="m-0">
                      {t.rich('archive.recent.delivered', { title, name, ...bold })}
                    </p>
                  )}
                  <span className="text-[12px] text-ink-muted">
                    {words.ago(event.at, now, timeZone)}
                    {event.kind === 'opened' && event.reaction
                      ? ` · ${t('archive.recent.openedReaction', { reaction: reaction(event.reaction) })}`
                      : null}
                    {event.kind === 'delivered' && !event.opened
                      ? ` · ${t('archive.recent.notOpened')}`
                      : null}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** "Qoralama kutmoqda": the draft last worked on. */
function WaitingDraft({ item }: { item: LetterListItem }) {
  const t = useTranslations('dashboard');
  const tSteps = useTranslations('studio.steps');
  const step = stepAt(Math.min(Math.max(item.currentStep, 1), STEP_COUNT));
  const em = { em: (chunks: ReactNode) => <em className="font-serif text-[17px]">{chunks}</em> };
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xs border border-ink/16 bg-paper px-5 py-4">
      <p className="m-0 text-[14px]">
        {item.title
          ? t.rich('archive.draft.waiting', { title: item.title, step: tSteps(step), ...em })
          : t('archive.draft.waitingUntitled', { step: tSteps(step) })}
      </p>
      <Link
        href={studioPath(item.id, step)}
        className="inline-flex min-h-11 items-center text-[14px] font-medium text-burgundy underline underline-offset-4"
      >
        {t('archive.draft.continue')}
      </Link>
    </div>
  );
}

/** "Javonda": the latest letters as envelopes. */
function Shelf({ items, now, timeZone }: { items: LetterListItem[]; now: Date; timeZone: string }) {
  const words = useLetterWords();
  const { t } = words;
  const status = useStatusText();
  return (
    <section aria-labelledby="shelf" className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="shelf" className="m-0 font-serif text-[28px] leading-none font-normal">
          {t('archive.shelf.title')}
        </h2>
        <Link
          href={dashboardRoutes.all}
          className="inline-flex min-h-11 items-center text-[14px] text-ink"
        >
          {t('archive.shelf.all')}
        </Link>
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-6 p-0">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={
                item.state === 'draft'
                  ? studioPath(item.id, stepAt(item.currentStep))
                  : letterDetailRoute(item.id)
              }
              className="flex flex-col gap-2.5 text-ink no-underline hover:text-burgundy"
            >
              <Envelope
                paper={item.look.paper}
                liner={item.look.liner}
                sealColor={item.look.seal}
                monogram={item.look.monogram}
                showSeal={item.state !== 'draft'}
                label={null}
              />
              <span className="font-serif text-[18px] leading-tight [overflow-wrap:anywhere]">
                {words.title(item)}
              </span>
              <span className="text-[12px] text-ink-muted">
                {status(item, now, timeZone, true)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
