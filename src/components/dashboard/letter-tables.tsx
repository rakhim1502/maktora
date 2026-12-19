import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { letterDetailRoute } from '@/config/routes';
import type { LetterListItem, LetterTab } from '@/features/dashboard/model';
import { STEP_COUNT, stepAt, studioPath } from '@/features/letters/steps';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { EnvelopeSwatch } from './envelope-swatch';
import { useLetterWords } from './format';
import { DeleteDraftButton, LetterActions } from './letter-actions';
import { LetterStatus } from './letter-status';

/**
 * The letter tables of D2 (all, sealed, put away), D3 (drafts), D4
 * (scheduled) and D5 (opened). Each keeps the design's columns; on narrow
 * screens the table scrolls sideways inside its own frame.
 */

interface TableProps {
  tab: LetterTab;
  items: LetterListItem[];
  now: Date;
  /** The viewer's zone, for "edited" and "opened" times. */
  timeZone: string;
}

function Table({
  label,
  head,
  children,
  minWidth = 680,
}: {
  label: string;
  head: { label: string; width: string; hidden?: boolean }[];
  children: ReactNode;
  minWidth?: number;
}) {
  return (
    // `relative`: screen-reader-only text inside must not widen the page.
    <div className="relative overflow-x-auto">
      <table aria-label={label} className="w-full border-collapse text-[14px]" style={{ minWidth }}>
        <thead>
          <tr>
            {head.map((h) => (
              <th
                key={h.label}
                scope="col"
                style={{ width: h.width }}
                className="border-b border-ink px-3.5 pb-2.5 text-left text-[11px] font-medium tracking-[0.14em] text-gold-ink uppercase"
              >
                {h.hidden ? <span className="sr-only">{h.label}</span> : h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Row({ children }: { children: ReactNode }) {
  return (
    <tr className="border-b border-ink/12 align-middle transition-colors duration-200 hover:bg-paper">
      {children}
    </tr>
  );
}

function Cell({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={cn('px-3.5 py-3', className)}>{children}</td>;
}

/** Envelope swatch, title (a link) and "Leylaga". */
function LetterCell({ item, href }: { item: LetterListItem; href: string }) {
  const words = useLetterWords();
  return (
    <div className="flex items-center gap-3.5">
      <EnvelopeSwatch look={item.look} />
      {/* Title and recipient are one link, so the whole name is a full-size target. */}
      <Link
        href={href}
        className="group flex min-h-11 min-w-[11rem] flex-col justify-center gap-0.5 no-underline"
      >
        <span className="font-serif text-[19px] leading-[1.15] [overflow-wrap:break-word] text-ink group-hover:text-burgundy">
          {words.title(item)}
        </span>
        <span className="text-[12px] text-ink-muted">{words.to(item.recipientName)}</span>
      </Link>
    </div>
  );
}

function actionLetter(item: LetterListItem, title: string) {
  return { id: item.id, title, state: item.state, archived: item.archived };
}

const hrefOf = (item: LetterListItem) =>
  item.state === 'draft' ? studioPath(item.id, 'letter') : letterDetailRoute(item.id);

export function LettersTable({ tab, items, now, timeZone }: TableProps) {
  switch (tab) {
    case 'drafts':
      return <DraftsTable tab={tab} items={items} now={now} timeZone={timeZone} />;
    case 'scheduled':
      return <ScheduledTable tab={tab} items={items} now={now} timeZone={timeZone} />;
    case 'opened':
      return <OpenedTable tab={tab} items={items} now={now} timeZone={timeZone} />;
    default:
      return <AllTable tab={tab} items={items} now={now} timeZone={timeZone} />;
  }
}

/** D2: Xat / Munosabat / Holat / Sana / ⋯ */
function AllTable({ tab, items, now, timeZone }: TableProps) {
  const words = useLetterWords();
  const { t } = words;
  return (
    <Table
      label={t(`tableLabels.${tab}`)}
      head={[
        { label: t('columns.letter'), width: '40%' },
        { label: t('columns.occasion'), width: '16%' },
        { label: t('columns.status'), width: '20%' },
        { label: t('columns.date'), width: '16%' },
        { label: t('columns.actions'), width: '8%', hidden: true },
      ]}
    >
      {items.map((item) => {
        const title = words.title(item);
        return (
          <Row key={item.id}>
            <Cell>
              <LetterCell item={item} href={hrefOf(item)} />
            </Cell>
            <Cell className="text-ink-soft">{words.occasion(item)}</Cell>
            <Cell>
              <LetterStatus item={item} now={now} timeZone={timeZone} />
            </Cell>
            <Cell className="whitespace-nowrap text-ink-muted">
              {item.publishedAt
                ? t('dates.sealed', {
                    date: words.date(item.publishedAt, timeZone, { shortMonth: true }),
                  })
                : t('dates.edited', {
                    date: words.date(item.updatedAt, timeZone, { shortMonth: true }),
                  })}
            </Cell>
            <Cell>
              <LetterActions letter={actionLetter(item, title)} />
            </Cell>
          </Row>
        );
      })}
    </Table>
  );
}

/** D3: Xat / Qayerda to‘xtagansiz / Tahrirlangan / Davom etish · O‘chirish */
function DraftsTable({ tab, items, now, timeZone }: TableProps) {
  const words = useLetterWords();
  const { t } = words;
  const tSteps = useTranslations('studio.steps');
  return (
    <Table
      label={t(`tableLabels.${tab}`)}
      head={[
        { label: t('columns.letter'), width: '38%' },
        { label: t('columns.where'), width: '24%' },
        { label: t('columns.edited'), width: '16%' },
        { label: t('columns.actions'), width: '22%', hidden: true },
      ]}
    >
      {items.map((item) => {
        const title = words.title(item);
        const step = Math.min(Math.max(item.currentStep, 1), STEP_COUNT);
        return (
          <Row key={item.id}>
            <Cell>
              <LetterCell item={item} href={studioPath(item.id, stepAt(step))} />
            </Cell>
            <Cell>
              <div className="flex flex-col gap-1.5">
                <span className="text-ink-soft">{tSteps(stepAt(step))}</span>
                <div
                  role="img"
                  aria-label={t('row.progress', { step })}
                  className="h-[3px] w-[120px] bg-ink/12"
                >
                  <div
                    className="h-full bg-burgundy"
                    style={{ width: `${(step / STEP_COUNT) * 100}%` }}
                  />
                </div>
              </div>
            </Cell>
            <Cell className="whitespace-nowrap text-ink-muted">
              {words.ago(item.updatedAt, now, timeZone)}
            </Cell>
            <Cell>
              <div className="flex items-center justify-end gap-1.5">
                <Link
                  href={studioPath(item.id, stepAt(step))}
                  className="inline-flex min-h-11 items-center rounded-xs border border-ink/30 px-4 text-[13px] text-ink no-underline hover:border-ink hover:text-ink"
                >
                  {t('row.continue')}
                </Link>
                <DeleteDraftButton letter={{ id: item.id, title }} />
              </div>
            </Cell>
          </Row>
        );
      })}
    </Table>
  );
}

/** D4: Xat / Ochiladi / Qulf / Yetkazish / Vaqtni o‘zgartirish */
function ScheduledTable({ tab, items, now }: TableProps) {
  const words = useLetterWords();
  const { t } = words;
  return (
    <Table
      label={t(`tableLabels.${tab}`)}
      head={[
        { label: t('columns.letter'), width: '34%' },
        { label: t('columns.opens'), width: '22%' },
        { label: t('columns.lock'), width: '10%' },
        { label: t('columns.delivery'), width: '12%' },
        { label: t('columns.actions'), width: '22%', hidden: true },
      ]}
    >
      {items.map((item) => {
        const title = words.title(item);
        return (
          <Row key={item.id}>
            <Cell>
              <LetterCell item={item} href={letterDetailRoute(item.id)} />
            </Cell>
            <Cell>
              {item.scheduledAt ? (
                <div className="flex flex-col gap-0.5">
                  <span className="whitespace-nowrap">
                    {words.date(item.scheduledAt, item.revealTimeZone, {
                      weekday: 'short',
                      shortMonth: true,
                      time: true,
                    })}
                  </span>
                  <span className="text-[12px] text-ink-muted">
                    {words.until(item.scheduledAt, now)}
                  </span>
                </div>
              ) : null}
            </Cell>
            <Cell className="text-ink-soft">{t(`lock.${item.lock}`)}</Cell>
            <Cell className="text-ink-soft">{t(`delivery.${item.deliveryChannel}`)}</Cell>
            <Cell>
              <div className="flex items-center justify-end gap-1">
                <Link
                  href={studioPath(item.id, 'privacy')}
                  className="inline-flex min-h-11 items-center px-2 text-[13px] whitespace-nowrap text-burgundy underline-offset-2 hover:underline"
                >
                  {t('row.reschedule')}
                </Link>
                <LetterActions letter={actionLetter(item, title)} />
              </div>
            </Cell>
          </Row>
        );
      })}
    </Table>
  );
}

/** D5: Xat / Ochilgan / O‘qish / Munosabat / Batafsil → */
function OpenedTable({ tab, items, timeZone }: TableProps) {
  const words = useLetterWords();
  const { t } = words;
  const tReactions = useTranslations('recipient.signature.reactions');
  return (
    <Table
      label={t(`tableLabels.${tab}`)}
      head={[
        { label: t('columns.letter'), width: '34%' },
        { label: t('columns.opened'), width: '16%' },
        { label: t('columns.reading'), width: '18%' },
        { label: t('columns.reaction'), width: '16%' },
        { label: t('columns.actions'), width: '16%', hidden: true },
      ]}
    >
      {items.map((item) => {
        const title = words.title(item);
        const minutes = item.readSeconds ? Math.max(1, Math.round(item.readSeconds / 60)) : null;
        const reading =
          item.readToEnd === null
            ? t('reading.unknown')
            : minutes === null
              ? item.readToEnd
                ? t('reading.toEnd')
                : t('reading.unknown')
              : item.readToEnd
                ? t('reading.toEndTime', { min: minutes })
                : t('reading.partTime', { min: minutes });
        return (
          <Row key={item.id}>
            <Cell>
              <LetterCell item={item} href={letterDetailRoute(item.id)} />
            </Cell>
            <Cell className="whitespace-nowrap text-ink-soft">
              {item.firstOpenedAt
                ? words.date(item.firstOpenedAt, timeZone, { shortMonth: true, time: true })
                : '—'}
            </Cell>
            <Cell className="text-ink-soft">{reading}</Cell>
            <Cell className="text-ink-soft">
              {item.reaction
                ? `«${tReactions(item.reaction)}»`
                : item.replied
                  ? t('repliedWrote')
                  : t('reactionNone')}
            </Cell>
            <Cell>
              <div className="flex items-center justify-end gap-1">
                <Link
                  href={letterDetailRoute(item.id)}
                  className="inline-flex min-h-11 items-center px-2 text-[13px] whitespace-nowrap text-burgundy underline-offset-2 hover:underline"
                >
                  {t('row.details')}
                </Link>
                <LetterActions letter={actionLetter(item, title)} />
              </div>
            </Cell>
          </Row>
        );
      })}
    </Table>
  );
}
