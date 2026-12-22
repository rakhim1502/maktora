import { StatusBadge, type LetterStatusTone } from '@/components/ui/status-badge';
import { adminUserRoute } from '@/config/routes';
import { shortId, type AdminLetter } from '@/features/admin/model';
import { Link } from '@/i18n/navigation';
import { useAdminWords } from './format';
import { LetterControl } from './letter-actions';
import { AdminCell, AdminRow, AdminTable } from './parts';

const TONES: Record<AdminLetter['state'], LetterStatusTone> = {
  draft: 'draft',
  scheduled: 'scheduled',
  delivered: 'delivered',
  opened: 'opened',
  revoked: 'closed',
  expired: 'closed',
};

/** Letters by the start of their id: titles, words and recipients are never loaded. */
export function AdminLettersTable({
  items,
  timeZone,
  showSender = true,
}: {
  items: AdminLetter[];
  timeZone: string;
  /** Off on the sender's own page. */
  showSender?: boolean;
}) {
  const words = useAdminWords(timeZone);
  const { t } = words;
  return (
    <AdminTable
      label={t('letters.tableLabel')}
      minWidth={showSender ? 880 : 680}
      head={[
        { label: t('letters.letter') },
        ...(showSender ? [{ label: t('letters.sender') }] : []),
        { label: t('letters.state') },
        { label: t('letters.sealed') },
        { label: t('letters.files'), end: true },
        { label: t('letters.actions'), hidden: true },
      ]}
    >
      {items.map((letter) => (
        <AdminRow key={letter.id}>
          <AdminCell>
            <span className="flex flex-col gap-0.5">
              <code className="font-mono text-[13px]">{shortId(letter.id)}</code>
              {letter.locked ? (
                <span className="text-[12px] text-ink-muted">{t('letters.locked')}</span>
              ) : null}
            </span>
          </AdminCell>
          {showSender ? (
            <AdminCell>
              <Link
                href={adminUserRoute(letter.ownerId)}
                className="flex min-h-11 min-w-[12rem] flex-col justify-center gap-0.5 no-underline"
              >
                <span className="text-[14px] font-medium [overflow-wrap:anywhere] text-burgundy">
                  {letter.ownerName ?? t('users.noName')}
                </span>
                <span className="text-[12px] [overflow-wrap:anywhere] text-ink-muted">
                  {letter.ownerEmail ?? t('users.noEmail')}
                </span>
              </Link>
            </AdminCell>
          ) : null}
          <AdminCell>
            <StatusBadge tone={letter.closed ? 'closed' : TONES[letter.state]}>
              {letter.closed
                ? t('letters.states.closed')
                : letter.state === 'scheduled'
                  ? t('letters.states.scheduled', {
                      date: words.date(letter.opensAt!, { shortMonth: true, time: true }),
                    })
                  : t(`letters.states.${letter.state}`)}
            </StatusBadge>
          </AdminCell>
          <AdminCell className="whitespace-nowrap text-ink-soft">
            {letter.sealedAt ? words.date(letter.sealedAt) : '—'}
          </AdminCell>
          <AdminCell end className="text-ink-soft">
            {letter.files}
          </AdminCell>
          <AdminCell end>
            {letter.state === 'draft' ? null : (
              <LetterControl letterId={letter.id} closed={letter.closed} />
            )}
          </AdminCell>
        </AdminRow>
      ))}
    </AdminTable>
  );
}
