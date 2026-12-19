import { useTranslations } from 'next-intl';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/empty-state';
import { letterTabRoutes, routes } from '@/config/routes';
import type { LatestReply, LetterCounts, LetterPage, LetterTab } from '@/features/dashboard/model';
import { Link } from '@/i18n/navigation';
import { useLetterWords } from './format';
import { LetterTabs } from './letter-tabs';
import { LettersTable } from './letter-tables';
import { DeskHeader, DeskPage } from './page-header';

/**
 * One letter list (D2–D5 and the two extra tabs) from data already loaded:
 * the page loads it on the server, the dev fixture passes its own.
 */
export interface LettersListData {
  tab: LetterTab;
  counts: LetterCounts;
  page: LetterPage;
  q: string;
  now: Date;
  timeZone: string;
  latestReply?: LatestReply | null;
}

const FOOTERS: Partial<Record<LetterTab, 'all' | 'drafts' | 'scheduled' | 'archived'>> = {
  all: 'all',
  sealed: 'all',
  drafts: 'drafts',
  scheduled: 'scheduled',
  archived: 'archived',
};

export function LettersListView({
  tab,
  counts,
  page,
  q,
  now,
  timeZone,
  latestReply,
}: LettersListData) {
  const t = useTranslations('dashboard');
  const footer = FOOTERS[tab];
  const empty = page.items.length === 0;

  return (
    <DeskPage>
      <DeskHeader eyebrow={t('eyebrow.letters')} title={t(`titles.${tab}`)} newLetter />
      <LetterTabs active={tab} counts={counts} q={q} />

      {q ? (
        <p
          role="status"
          className="m-0 flex flex-wrap items-center gap-3 text-[13px] text-ink-muted"
        >
          {empty ? t('search.none', { q }) : t('search.summary', { q, count: page.total })}
          <Link href={letterTabRoutes[tab]} className="inline-flex min-h-11 items-center text-ink">
            {t('search.clear')}
          </Link>
        </p>
      ) : null}

      {tab === 'scheduled' && !empty ? <ScheduledTimeline data={{ page, now }} /> : null}
      {tab === 'opened' && latestReply ? (
        <ReplyCard reply={latestReply} timeZone={timeZone} />
      ) : null}

      {empty && !q ? (
        <EmptyTab tab={tab} />
      ) : empty ? null : (
        <LettersTable tab={tab} items={page.items} now={now} timeZone={timeZone} />
      )}

      {page.pageCount > 1 ? <Pagination tab={tab} q={q} page={page} /> : null}

      {footer && !empty ? (
        <p className="m-0 text-[13px] text-ink-muted">{t(`footer.${footer}`)}</p>
      ) : null}
    </DeskPage>
  );
}

function EmptyTab({ tab }: { tab: LetterTab }) {
  const t = useTranslations('dashboard.emptyTabs');
  return (
    <EmptyState
      className="py-10"
      title={t(`${tab}.title`)}
      body={t(`${tab}.body`)}
      action={
        tab === 'drafts' || tab === 'all' ? (
          <ButtonLink href={routes.create} size="lg">
            {t('cta')}
          </ButtonLink>
        ) : undefined
      }
    />
  );
}

function Pagination({ tab, q, page }: { tab: LetterTab; q: string; page: LetterPage }) {
  const t = useTranslations('dashboard.pagination');
  const href = (n: number) => ({
    pathname: letterTabRoutes[tab],
    query: { ...(q ? { q } : {}), ...(n > 1 ? { page: String(n) } : {}) },
  });
  const link = 'inline-flex min-h-11 items-center px-3 text-[14px] text-ink';
  return (
    <nav aria-label={t('label')} className="flex items-center justify-between gap-4">
      {page.page > 1 ? (
        <Link href={href(page.page - 1)} rel="prev" className={link}>
          ← {t('previous')}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-[13px] text-ink-muted">
        {t('page', { page: page.page, count: page.pageCount })}
      </span>
      {page.page < page.pageCount ? (
        <Link href={href(page.page + 1)} rel="next" className={link}>
          {t('next')} →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** D4 "Yaqinda ochiladi": the next openings on a dark band. */
function ScheduledTimeline({ data }: { data: { page: LetterPage; now: Date } }) {
  const words = useLetterWords();
  const { t } = words;
  const next = data.page.items.filter((i) => i.scheduledAt).slice(0, 4);
  return (
    <section
      aria-labelledby="soon"
      className="on-dark flex flex-col gap-5 rounded-xs bg-ink px-[clamp(20px,3vw,36px)] py-7 text-ivory"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="soon" className="m-0 font-serif text-[28px] leading-none font-normal">
          {t('soon.title')}
        </h2>
        <span className="text-[13px] text-ivory/75">{t('soon.note')}</span>
      </div>
      <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-5 p-0">
        {next.map((item) => (
          <li key={item.id} className="flex flex-col gap-1.5 border-t border-gold/50 pt-3">
            <span className="text-[13px] text-gold-soft">
              {words.date(item.scheduledAt!, item.revealTimeZone, { year: true })}
            </span>
            <span className="font-serif text-[19px] leading-tight">
              {words.title(item)}
              {item.recipientName ? ` — ${item.recipientName}` : ''}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** D5's reply card: the latest words a recipient wrote back. */
function ReplyCard({ reply, timeZone }: { reply: LatestReply; timeZone: string }) {
  const words = useLetterWords();
  const { t } = words;
  return (
    <section
      aria-label={t('replyCard.label')}
      className="flex flex-col gap-4 rounded-xs bg-linen px-[clamp(20px,3vw,36px)] py-7"
    >
      <span className="text-[12px] tracking-[0.16em] text-gold-ink uppercase">
        {t('replyCard.wrote', {
          name: reply.recipientName ?? t('archive.recent.someone'),
          date: words.date(reply.at, timeZone),
        })}
      </span>
      <blockquote className="m-0 font-serif text-[clamp(24px,3vw,34px)] leading-[1.25] [overflow-wrap:anywhere] italic">
        «{reply.message}»
      </blockquote>
      <ButtonLink href={routes.create} variant="secondary" className="self-start">
        {t('replyCard.answer')}
      </ButtonLink>
    </section>
  );
}
