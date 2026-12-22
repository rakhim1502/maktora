import { useLocale } from 'next-intl';
import { Button } from '@/components/ui/button';
import { controlClasses } from '@/components/ui/field';
import { StatusBadge } from '@/components/ui/status-badge';
import { adminRoutes, adminUserRoute } from '@/config/routes';
import type { AdminAccount, AdminPage } from '@/features/admin/model';
import { getPathname, Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { useAdminWords } from './format';
import { AdminCell, AdminPageFrame, AdminPagination, AdminRow, AdminTable } from './parts';

/** /admin/users: everyone with an account, newest first. Search is a plain GET form. */
export function AccountsView({
  page,
  q,
  timeZone,
}: {
  page: AdminPage<AdminAccount>;
  q: string;
  timeZone: string;
}) {
  const words = useAdminWords(timeZone);
  const { t } = words;
  const locale = useLocale() as 'uz' | 'en';
  return (
    <AdminPageFrame title={t('users.title')}>
      <form
        role="search"
        method="get"
        action={getPathname({ href: adminRoutes.users, locale })}
        className="flex flex-wrap items-end gap-3"
      >
        <div className="flex w-full max-w-[360px] flex-col gap-2">
          <label htmlFor="account-search" className="text-[13px] font-medium">
            {t('users.searchLabel')}
          </label>
          <input
            id="account-search"
            type="search"
            name="q"
            defaultValue={q}
            maxLength={100}
            autoComplete="off"
            className={cn(controlClasses, 'min-h-12')}
          />
        </div>
        <Button type="submit" variant="secondary">
          {t('users.searchSubmit')}
        </Button>
        {q ? (
          <Link
            href={adminRoutes.users}
            className="inline-flex min-h-12 items-center text-[14px] text-ink"
          >
            {t('users.searchClear')}
          </Link>
        ) : null}
      </form>

      <p role="status" className="m-0 text-[13px] text-ink-muted">
        {page.items.length === 0
          ? t('users.none')
          : t(q ? 'users.found' : 'users.total', { count: page.total })}
      </p>

      {page.items.length > 0 ? (
        <AdminTable
          label={t('users.tableLabel')}
          minWidth={820}
          head={[
            { label: t('users.person') },
            { label: t('users.joined') },
            { label: t('users.lastSeen') },
            { label: t('users.letters') },
            { label: t('users.plan') },
          ]}
        >
          {page.items.map((account) => (
            <AdminRow key={account.id}>
              <AdminCell>
                <div className="flex items-center gap-3">
                  <Link
                    href={adminUserRoute(account.id)}
                    className="flex min-h-11 min-w-[14rem] flex-col justify-center gap-0.5 no-underline"
                  >
                    <span className="text-[15px] font-medium [overflow-wrap:anywhere] text-burgundy">
                      {account.name ?? t('users.noName')}
                    </span>
                    <span className="text-[12px] [overflow-wrap:anywhere] text-ink-muted">
                      {account.email ?? t('users.noEmail')}
                    </span>
                  </Link>
                  {account.blocked ? (
                    <StatusBadge tone="closed">{t('users.blocked')}</StatusBadge>
                  ) : null}
                </div>
              </AdminCell>
              <AdminCell className="whitespace-nowrap text-ink-soft">
                {words.date(account.joinedAt)}
              </AdminCell>
              <AdminCell className="whitespace-nowrap text-ink-soft">
                {account.lastSignInAt ? words.date(account.lastSignInAt) : t('users.never')}
              </AdminCell>
              <AdminCell className="text-ink-soft">
                {t('users.counts', { sealed: account.sealed, drafts: account.drafts })}
              </AdminCell>
              <AdminCell className="text-ink-soft">
                {account.plan ? t(`plans.${account.plan.id}`) : t('users.noPlan')}
              </AdminCell>
            </AdminRow>
          ))}
        </AdminTable>
      ) : null}
      <AdminPagination
        pathname={adminRoutes.users}
        query={q ? { q } : {}}
        page={page.page}
        pageCount={page.pageCount}
      />
    </AdminPageFrame>
  );
}
