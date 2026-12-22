import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccountsView } from '@/components/admin/accounts-view';
import { adminMetadata, adminTimeZone, type AdminSearchParams } from '@/components/admin/page-data';
import { SetupNeeded } from '@/components/admin/parts';
import { adminRoutes } from '@/config/routes';
import { cleanAccountSearch } from '@/features/admin/model';
import { requireAdmin } from '@/features/admin/server/access';
import { listAccounts } from '@/features/admin/server/queries';
import { parsePage } from '@/features/dashboard/model';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  return adminMetadata(await resolveLocaleParam(params), adminRoutes.users);
}

export default async function AdminUsersPage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: AdminSearchParams;
}) {
  const locale = await resolveLocaleParam(params);
  const user = await requireAdmin(locale, adminRoutes.users);
  const query = await searchParams;
  const q = cleanAccountSearch(query.q);
  const [page, timeZone] = await Promise.all([
    listAccounts(q, parsePage(query.page), new Date()),
    adminTimeZone(user.id),
  ]);
  if (!page) {
    const t = await getTranslations({ locale, namespace: 'admin' });
    return <SetupNeeded title={t('users.title')} />;
  }
  return <AccountsView page={page} q={q} timeZone={timeZone} />;
}
