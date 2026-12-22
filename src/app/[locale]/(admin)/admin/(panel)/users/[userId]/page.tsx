import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AccountView } from '@/components/admin/account-view';
import { adminMetadata, adminTimeZone, UUID } from '@/components/admin/page-data';
import { SetupNeeded } from '@/components/admin/parts';
import { adminRoutes, adminUserRoute } from '@/config/routes';
import { requireAdmin } from '@/features/admin/server/access';
import { getAccount, listAdminLetters } from '@/features/admin/server/queries';
import { resolveLocaleParam } from '@/i18n/params';

type Params = Promise<{ locale: string; userId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return adminMetadata(await resolveLocaleParam(params), adminRoutes.users);
}

export default async function AdminUserPage({ params }: { params: Params }) {
  const locale = await resolveLocaleParam(params);
  const { userId } = await params;
  const user = await requireAdmin(
    locale,
    UUID.test(userId) ? adminUserRoute(userId) : adminRoutes.users,
  );
  if (!UUID.test(userId)) notFound();
  const now = new Date();
  const [account, letters, timeZone] = await Promise.all([
    getAccount(userId, now),
    listAdminLetters({ filter: 'all', owner: userId, page: 1 }, now),
    adminTimeZone(user.id),
  ]);
  if (account === 'notFound') notFound();
  if (!account || !letters) {
    const t = await getTranslations({ locale, namespace: 'admin' });
    return <SetupNeeded title={t('users.title')} />;
  }
  return (
    <AccountView
      account={account}
      letters={letters}
      isSelf={account.id === user.id}
      timeZone={timeZone}
    />
  );
}
