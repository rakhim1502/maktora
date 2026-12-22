import { adminRoutes } from '@/config/routes';
import {
  LETTER_FILTERS,
  type AdminLetter,
  type AdminPage,
  type LetterFilter,
} from '@/features/admin/model';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { useAdminWords } from './format';
import { FindLetter } from './letter-actions';
import { AdminLettersTable } from './letters-table';
import { AdminPageFrame, AdminPagination, Panel } from './parts';

/** /admin/letters: find a reported link, and every letter's state. */
export function AdminLettersView({
  page,
  filter,
  userId,
  letterId,
  timeZone,
}: {
  page: AdminPage<AdminLetter>;
  filter: LetterFilter;
  /** Only this account's letters. */
  userId?: string;
  /** Only this letter (after finding a link). */
  letterId?: string;
  timeZone: string;
}) {
  const { t } = useAdminWords(timeZone);
  const narrowed = letterId ? 'oneLetter' : userId ? 'ofUser' : null;
  const query: Record<string, string> = userId ? { user: userId } : {};

  return (
    <AdminPageFrame title={t('letters.title')}>
      <Panel id="find" title={t('letters.find.title')}>
        <p className="m-0 text-[14px] text-ink-soft">{t('letters.find.body')}</p>
        <FindLetter />
      </Panel>

      {letterId ? null : (
        <nav aria-label={t('letters.filterLabel')} className="border-b border-ink/16">
          <ul className="m-0 -mb-px flex [scrollbar-width:none] list-none gap-7 overflow-x-auto p-0">
            {LETTER_FILTERS.map((f) => (
              <li key={f} className="flex">
                <Link
                  href={{
                    pathname: adminRoutes.letters,
                    query: { ...query, ...(f === 'all' ? {} : { filter: f }) },
                  }}
                  aria-current={f === filter ? 'page' : undefined}
                  className={cn(
                    'flex min-h-[46px] items-center border-b-2 text-[14px] whitespace-nowrap no-underline',
                    f === filter
                      ? 'border-burgundy font-medium text-ink hover:text-ink'
                      : 'border-transparent text-ink-muted hover:text-ink',
                  )}
                >
                  {t(`letters.filters.${f}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <p role="status" className="m-0 flex flex-wrap items-center gap-3 text-[13px] text-ink-muted">
        {narrowed ? t(`letters.${narrowed}`) : null}
        {page.items.length === 0
          ? t('letters.none')
          : letterId
            ? null
            : t('letters.total', { count: page.total })}
        {narrowed ? (
          <Link
            href={adminRoutes.letters}
            className="inline-flex min-h-11 items-center text-[14px] text-ink"
          >
            {t('letters.showAll')}
          </Link>
        ) : null}
      </p>

      {page.items.length > 0 ? <AdminLettersTable items={page.items} timeZone={timeZone} /> : null}
      <AdminPagination
        pathname={adminRoutes.letters}
        query={{ ...query, ...(filter === 'all' ? {} : { filter }) }}
        page={page.page}
        pageCount={page.pageCount}
      />
      <p className="m-0 text-[13px] text-ink-muted">{t('privacyNote')}</p>
    </AdminPageFrame>
  );
}
