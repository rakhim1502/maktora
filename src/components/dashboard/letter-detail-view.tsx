import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Envelope } from '@/components/envelope';
import { ButtonLink } from '@/components/ui/button-link';
import { StatusBadge } from '@/components/ui/status-badge';
import { dashboardRoutes, routes } from '@/config/routes';
import { formatDuration, type TimelineEntry } from '@/features/dashboard/model';
import type { LetterDetail } from '@/features/dashboard/server/queries';
import type { AnalyticsLevel } from '@/features/profiles/settings';
import { TEMPLATES } from '@/features/templates/catalog';
import { Link } from '@/i18n/navigation';
import { useLetterWords } from './format';
import { LetterActions } from './letter-actions';
import { LetterStatus } from './letter-status';
import { DeskPage } from './page-header';

/** D6 · one letter: its numbers, the evening it was opened, and where they lingered. */
export interface LetterDetailData {
  detail: LetterDetail;
  now: Date;
  timeZone: string;
  analyticsLevel: AnalyticsLevel;
}

export function LetterDetailView({ detail, now, timeZone, analyticsLevel }: LetterDetailData) {
  const words = useLetterWords();
  const { t } = words;
  const tTemplates = useTranslations('templates.items');
  const { item, activity } = detail;
  const title = words.title(item);
  const template = TEMPLATES.find((tpl) => tpl.slug === detail.templateSlug);
  const opened = item.state === 'opened';
  const back = opened
    ? { href: dashboardRoutes.opened, label: t('detail.back') }
    : { href: dashboardRoutes.all, label: t('detail.backAll') };

  const meta = [
    item.publishedAt
      ? t('detail.meta', {
          to: words.to(item.recipientName),
          date: words.date(item.publishedAt, timeZone, { time: true }),
        })
      : t('detail.metaDraft', { to: words.to(item.recipientName) }),
    template ? tTemplates(`${template.slug}.name`) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <DeskPage>
      <Link
        href={back.href}
        className="inline-flex min-h-11 items-center self-start text-[14px] text-ink-muted hover:text-ink"
      >
        {back.label}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex min-w-0 flex-wrap items-center gap-6">
          <div className="w-[120px] flex-none">
            <Envelope
              paper={item.look.paper}
              liner={item.look.liner}
              sealColor={item.look.seal}
              monogram={item.look.monogram}
              showSeal={item.state !== 'draft'}
              label={null}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-[12px] tracking-[0.16em] text-gold-ink uppercase">
              {t('eyebrow.detail')}
            </span>
            <h1 className="m-0 font-serif text-[clamp(32px,4.4vw,44px)] leading-[1.05] font-normal [overflow-wrap:anywhere]">
              {title}
            </h1>
            <span className="text-[13px] text-ink-muted">{meta}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {opened && activity.readToEnd ? (
            <StatusBadge tone="opened">{t('detail.badgeToEnd')}</StatusBadge>
          ) : (
            <LetterStatus item={item} now={now} timeZone={timeZone} />
          )}
          <LetterActions
            letter={{ id: item.id, title, state: item.state, archived: item.archived }}
            showDetails={false}
          />
        </div>
      </header>

      <LinkNote detail={detail} timeZone={timeZone} />

      {analyticsLevel === 'off' && !activity.openCount ? (
        <p className="m-0 text-[14px] text-ink-muted">{t('detail.off')}</p>
      ) : (
        <Stats detail={detail} />
      )}

      <div className="grid gap-9 desktop:grid-cols-2">
        <section aria-labelledby="evening" className="flex flex-col gap-4">
          <h2 id="evening" className="m-0 font-serif text-[28px] leading-none font-normal">
            {t('detail.evening')}
          </h2>
          {activity.timeline.length === 0 ? (
            <p className="m-0 text-[14px] text-ink-muted">
              {opened ? t('detail.noActivity') : t('detail.notOpened')}
            </p>
          ) : (
            <Timeline
              entries={activity.timeline}
              timeZone={timeZone}
              photoCount={activity.photoCount}
            />
          )}
          {analyticsLevel === 'basic' ? (
            <p className="m-0 text-[13px] text-ink-muted">{t('detail.basicOnly')}</p>
          ) : null}
        </section>

        <section aria-labelledby="lingered" className="flex flex-col gap-4">
          <h2 id="lingered" className="m-0 font-serif text-[28px] leading-none font-normal">
            {t('detail.lingered')}
          </h2>
          {activity.stages.length > 0 ? (
            <Lingered stages={activity.stages} />
          ) : (
            <p className="m-0 text-[14px] text-ink-muted">{t('detail.noActivity')}</p>
          )}
          <p className="m-0 flex gap-2.5 rounded-xs bg-linen px-4 py-3 text-[13px] leading-[1.55] text-ink-soft">
            <span>
              {t('detail.privacy')}{' '}
              <Link
                href={dashboardRoutes.privacy}
                className="text-ink underline underline-offset-2"
              >
                {t('detail.privacyLink')}
              </Link>
            </span>
          </p>
        </section>
      </div>

      <Replies detail={detail} timeZone={timeZone} />
    </DeskPage>
  );
}

/** Every written reply, in full: the emails only name the reaction (D5's card shows the latest). */
function Replies({ detail, timeZone }: { detail: LetterDetail; timeZone: string }) {
  const words = useLetterWords();
  const { t } = words;
  const written = detail.replies.filter((r) => r.message);
  if (written.length === 0) return null;
  const name = detail.item.recipientName ?? t('archive.recent.someone');
  return (
    <section aria-label={t('replyCard.label')} className="flex flex-col gap-4">
      {written.map((reply) => (
        <figure
          key={reply.at}
          className="m-0 flex flex-col gap-4 rounded-xs bg-linen px-[clamp(20px,3vw,36px)] py-7"
        >
          <figcaption className="text-[12px] tracking-[0.16em] text-gold-ink uppercase">
            {t('replyCard.wrote', { name, date: words.date(reply.at, timeZone) })}
          </figcaption>
          <blockquote className="m-0 font-serif text-[clamp(22px,2.6vw,30px)] leading-[1.3] [overflow-wrap:anywhere] whitespace-pre-line italic">
            «{reply.message}»
          </blockquote>
        </figure>
      ))}
      <ButtonLink href={routes.create} variant="secondary" className="self-start">
        {t('replyCard.answer')}
      </ButtonLink>
    </section>
  );
}

function LinkNote({ detail, timeZone }: { detail: LetterDetail; timeZone: string }) {
  const words = useLetterWords();
  const { t } = words;
  const { item } = detail;
  let text: string | null = null;
  if (item.state === 'revoked' && detail.revokedAt)
    text = t('detail.linkRevoked', {
      date: words.date(detail.revokedAt, timeZone, { time: true }),
    });
  else if (item.state === 'expired' && detail.expiresAt)
    text = t('detail.linkExpired', {
      date: words.date(detail.expiresAt, timeZone, { time: true }),
    });
  else if (detail.expiresAt && item.state !== 'draft')
    text = t('detail.linkExpires', {
      date: words.date(detail.expiresAt, timeZone, { time: true }),
    });
  return text ? <p className="m-0 text-[13px] text-ink-muted">{text}</p> : null;
}

/** The four numbers of D6. Missing measurements show a dash, never a made-up zero. */
function Stats({ detail }: { detail: LetterDetail }) {
  const t = useTranslations('dashboard.detail');
  const { activity } = detail;
  const stats: { label: string; value: string }[] = [
    { label: t('opens'), value: String(activity.openCount) },
    { label: t('time'), value: activity.seconds ? formatDuration(activity.seconds) : t('none') },
  ];
  if (activity.photoCount > 0)
    stats.push({
      label: t('photos'),
      value: t('photosValue', { seen: activity.photosSeen, total: activity.photoCount }),
    });
  stats.push(
    activity.videoPlays > 0 && activity.audioPlays === 0
      ? { label: t('film'), value: t('timesValue', { n: activity.videoPlays }) }
      : {
          label: t('voice'),
          value: activity.audioPlays ? t('timesValue', { n: activity.audioPlays }) : t('none'),
        },
  );
  return (
    <dl
      aria-label={t('statsLabel')}
      className="m-0 grid grid-cols-2 gap-px border border-ink/14 bg-ink/14 tablet:grid-cols-4"
    >
      {stats.map((s) => (
        <div key={s.label} className="flex flex-col-reverse gap-1.5 bg-ivory px-5 py-4">
          <dt className="text-[13px] text-ink-muted">{s.label}</dt>
          <dd className="m-0 font-serif text-[38px] leading-none">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Timeline({
  entries,
  timeZone,
  photoCount,
}: {
  entries: TimelineEntry[];
  timeZone: string;
  photoCount: number;
}) {
  const words = useLetterWords();
  const t = useTranslations('dashboard.detail.timeline');
  const tReactions = useTranslations('recipient.signature.reactions');
  const muted = { muted: (chunks: ReactNode) => <span className="text-ink-muted">{chunks}</span> };
  const time = (iso: string) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso));

  const text = (e: TimelineEntry): ReactNode => {
    switch (e.kind) {
      case 'opened':
        return t('opened');
      case 'sealBroken':
        return t('sealBroken');
      case 'readToEnd':
        return t('readToEnd');
      case 'photos':
        return e.seen >= Math.max(e.total, photoCount)
          ? t('photosAll')
          : t('photosSome', { seen: e.seen, total: Math.max(e.total, photoCount) });
      case 'audio':
        return e.times > 1 ? t.rich('audioTimes', { n: e.times, ...muted }) : t('audio');
      case 'video':
        return t('video');
      case 'surprise':
        return t('surprise');
      case 'reaction':
        return t.rich('reaction', {
          reaction: tReactions.has(e.reaction as 'smiling')
            ? tReactions(e.reaction as 'smiling')
            : e.reaction,
          ...muted,
        });
      case 'reopened':
        return t.rich('reopened', { date: words.date(e.at, timeZone, { time: true }), ...muted });
    }
  };

  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {entries.map((e, i) => (
        <li
          key={`${e.kind}-${e.at}-${i}`}
          className="grid grid-cols-[48px_14px_minmax(0,1fr)] items-baseline gap-2 py-2 text-[14px]"
        >
          <span className="text-[12px] text-ink-muted tabular-nums">{time(e.at)}</span>
          <span aria-hidden className="size-2 self-center rounded-full bg-gold" />
          <span>{text(e)}</span>
        </li>
      ))}
    </ol>
  );
}

/** "Qayerda ko‘proq to‘xtadi": seconds per moment as bars, described in words too. */
function Lingered({ stages }: { stages: { stage: string; seconds: number }[] }) {
  const t = useTranslations('dashboard.detail');
  const max = Math.max(...stages.map((s) => s.seconds));
  const label = (stage: string) => t(`stages.${stage as 'message'}`);
  return (
    <div
      role="img"
      aria-label={t('lingeredLabel', {
        list: stages.map((s) => `${label(s.stage)} ${formatDuration(s.seconds)}`).join(', '),
      })}
      className="flex flex-col gap-3.5"
    >
      {stages.map((s) => (
        <div key={s.stage} className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[13px]">
            <span>{label(s.stage)}</span>
            <span className="text-ink-muted tabular-nums">{formatDuration(s.seconds)}</span>
          </div>
          <div className="h-1.5 bg-ink/10">
            <div className="h-full bg-burgundy" style={{ width: `${(s.seconds / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
