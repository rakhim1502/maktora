import { InlineMessage } from '@/components/ui/inline-message';
import { StatusBadge } from '@/components/ui/status-badge';
import { messageTotals, type AdminOverview, type SystemStatus } from '@/features/admin/model';
import { DailyChart } from './daily-chart';
import { useAdminWords } from './format';
import { AdminCell, AdminPageFrame, AdminRow, AdminTable, Panel } from './parts';

const SYSTEM = ['email', 'telegram', 'jobs', 'links', 'locks'] as const;

/** /admin: how Maktora is doing, in counts. */
export function OverviewView({
  overview,
  system,
  now,
  timeZone,
}: {
  overview: AdminOverview;
  system: SystemStatus;
  now: Date;
  timeZone: string;
}) {
  const words = useAdminWords(timeZone);
  // Calendar days, already in the viewer's zone: never shifted again.
  const days = useAdminWords('UTC');
  const { t, number } = words;
  const week = (n: number) => t('overview.week', { n: number(n) });
  const tiles = [
    {
      key: 'accounts',
      value: number(overview.accounts),
      notes: [
        week(overview.accountsWeek),
        ...(overview.blocked > 0 ? [t('overview.blockedNote', { n: overview.blocked })] : []),
      ],
    },
    {
      key: 'sealed',
      value: number(overview.sealed),
      notes: [week(overview.sealedWeek), t('overview.draftsNote', { n: overview.drafts })],
    },
    { key: 'opened', value: number(overview.opened), notes: [week(overview.openedWeek)] },
    { key: 'scheduled', value: number(overview.scheduled), notes: [] },
    { key: 'replies', value: number(overview.replies), notes: [] },
    { key: 'media', value: words.bytes(overview.mediaBytes), notes: [] },
  ] as const;
  const messages = messageTotals(overview.messages);
  const anyMessages = overview.messages.length > 0;

  return (
    <AdminPageFrame title={t('overview.title')}>
      <p className="m-0 text-[13px] text-ink-muted">
        {t('overview.updated', { date: words.dateTime(now.toISOString()) })}
      </p>
      {system.testSite ? (
        <InlineMessage tone="warning">{t('overview.testSite')}</InlineMessage>
      ) : null}

      <dl className="m-0 grid grid-cols-2 gap-px border border-ink/14 bg-ink/14 tablet:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.key} className="flex flex-col gap-1.5 bg-paper p-5">
            <dt className="text-[13px] text-ink-muted">{t(`overview.tiles.${tile.key}`)}</dt>
            <dd className="m-0 flex flex-col gap-1.5">
              <span className="font-serif text-[clamp(34px,4vw,44px)] leading-none">
                {tile.value}
              </span>
              {tile.notes.map((note) => (
                <span key={note} className="text-[12px] text-ink-muted">
                  {note}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="daily" className="flex flex-col gap-4">
        <h2 id="daily" className="m-0 font-serif text-[28px] leading-none font-normal">
          {t('overview.dailyTitle', { days: overview.daily.length })}
        </h2>
        <div className="grid gap-4 desktop:grid-cols-3">
          <DailyChart series="accounts" daily={overview.daily} />
          <DailyChart series="sealed" daily={overview.daily} />
          <DailyChart series="opened" daily={overview.daily} />
        </div>
        <details>
          <summary className="flex min-h-11 w-fit cursor-pointer items-center text-[14px] text-burgundy underline-offset-2 hover:underline">
            {t('overview.tableToggle')}
          </summary>
          <AdminTable
            label={t('overview.tableLabel')}
            minWidth={520}
            head={[
              { label: t('overview.day') },
              { label: t('overview.series.accounts'), end: true },
              { label: t('overview.series.sealed'), end: true },
              { label: t('overview.series.opened'), end: true },
            ]}
          >
            {[...overview.daily].reverse().map((d) => (
              <AdminRow key={d.day}>
                <AdminCell>{days.date(`${d.day}T00:00:00Z`)}</AdminCell>
                <AdminCell end>{number(d.accounts)}</AdminCell>
                <AdminCell end>{number(d.sealed)}</AdminCell>
                <AdminCell end>{number(d.opened)}</AdminCell>
              </AdminRow>
            ))}
          </AdminTable>
        </details>
      </section>

      <div className="grid gap-4 desktop:grid-cols-2">
        <Panel id="messages" title={t('overview.messagesTitle')}>
          {anyMessages ? (
            <AdminTable
              label={t('overview.messagesTitle')}
              head={[
                { label: t('overview.channel') },
                { label: t('overview.sent'), end: true },
                { label: t('overview.notSent'), end: true },
                { label: t('overview.failed'), end: true },
              ]}
            >
              {messages.map((m) => (
                <AdminRow key={m.channel}>
                  <AdminCell>{t(`overview.channels.${m.channel}`)}</AdminCell>
                  <AdminCell end>{number(m.sent)}</AdminCell>
                  <AdminCell end>{number(m.notSent)}</AdminCell>
                  <AdminCell end className={m.failed > 0 ? 'font-medium text-error' : undefined}>
                    {number(m.failed)}
                  </AdminCell>
                </AdminRow>
              ))}
            </AdminTable>
          ) : (
            <p className="m-0 text-[14px] text-ink-muted">{t('overview.messagesNone')}</p>
          )}
        </Panel>
        <Panel id="system" title={t('overview.systemTitle')}>
          <dl className="m-0 flex flex-col">
            {SYSTEM.map((key) => (
              <div
                key={key}
                className="flex min-h-11 items-center justify-between gap-4 border-b border-ink/12 last:border-0"
              >
                <dt className="text-[14px]">{t(`overview.system.${key}`)}</dt>
                <dd className="m-0">
                  <StatusBadge tone={system[key] ? 'opened' : 'closed'}>
                    {system[key] ? t('overview.on') : t('overview.off')}
                  </StatusBadge>
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
      <p className="m-0 text-[13px] text-ink-muted">{t('privacyNote')}</p>
    </AdminPageFrame>
  );
}
