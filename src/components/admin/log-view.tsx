import { adminRoutes, adminUserRoute } from '@/config/routes';
import { shortId, type AdminLogEntry } from '@/features/admin/model';
import { Link } from '@/i18n/navigation';
import { useAdminWords } from './format';
import { AdminCell, AdminPageFrame, AdminRow, AdminTable } from './parts';

/** /admin/log: what was changed from the panel, newest first. */
export function LogView({ entries, timeZone }: { entries: AdminLogEntry[]; timeZone: string }) {
  const words = useAdminWords(timeZone);
  const { t } = words;
  const link = 'inline-flex min-h-11 items-center text-[13px] text-burgundy';
  return (
    <AdminPageFrame title={t('log.title')}>
      {entries.length === 0 ? (
        <p className="m-0 text-[14px] text-ink-muted">{t('log.none')}</p>
      ) : (
        <>
          <p className="m-0 text-[14px] text-ink-soft">{t('log.body', { n: entries.length })}</p>
          <AdminTable
            label={t('log.tableLabel')}
            minWidth={640}
            head={[{ label: t('log.when') }, { label: t('log.what') }, { label: t('log.target') }]}
          >
            {entries.map((entry) => (
              <AdminRow key={entry.id}>
                <AdminCell className="whitespace-nowrap text-ink-soft">
                  {words.dateTime(entry.at)}
                </AdminCell>
                <AdminCell>
                  {t(`log.actions.${entry.action}`, {
                    plan: entry.plan ? t(`plans.${entry.plan}`) : '—',
                  })}
                </AdminCell>
                <AdminCell>
                  <span className="flex flex-wrap gap-x-4">
                    {entry.targetLetter ? (
                      <Link
                        href={{ pathname: adminRoutes.letters, query: { id: entry.targetLetter } }}
                        className={link}
                      >
                        {t('log.letter', { id: shortId(entry.targetLetter) })}
                      </Link>
                    ) : null}
                    {entry.targetUser ? (
                      <Link href={adminUserRoute(entry.targetUser)} className={link}>
                        {t('log.account', { id: shortId(entry.targetUser) })}
                      </Link>
                    ) : null}
                  </span>
                </AdminCell>
              </AdminRow>
            ))}
          </AdminTable>
        </>
      )}
    </AdminPageFrame>
  );
}
