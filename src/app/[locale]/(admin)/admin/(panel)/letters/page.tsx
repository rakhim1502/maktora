import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AdminLettersView } from '@/components/admin/letters-view';
import {
  adminMetadata,
  adminTimeZone,
  UUID,
  type AdminSearchParams,
} from '@/components/admin/page-data';
import { SetupNeeded } from '@/components/admin/parts';
import { adminRoutes } from '@/config/routes';
import { parseLetterFilter } from '@/features/admin/model';
import { requireAdmin } from '@/features/admin/server/access';
import { listAdminLetters } from '@/features/admin/server/queries';
import { parsePage } from '@/features/dashboard/model';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  return adminMetadata(await resolveLocaleParam(params), adminRoutes.letters);
}

const uuid = (value: unknown) =>
  typeof value === 'string' && UUID.test(value) ? value : undefined;

/** ?filter=, ?user= (one account's letters), ?id= (one letter), ?page=. */
export default async function AdminLettersPage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: AdminSearchParams;
}) {
  const locale = await resolveLocaleParam(params);
  const user = await requireAdmin(locale, adminRoutes.letters);
  const query = await searchParams;
  const letterId = uuid(query.id);
  const userId = letterId ? undefined : uuid(query.user);
  const filter = letterId ? 'all' : parseLetterFilter(query.filter);
  const [page, timeZone] = await Promise.all([
    listAdminLetters(
      { filter, owner: userId, letter: letterId, page: letterId ? 1 : parsePage(query.page) },
      new Date(),
    ),
    adminTimeZone(user.id),
  ]);
  if (!page) {
    const t = await getTranslations({ locale, namespace: 'admin' });
    return <SetupNeeded title={t('letters.title')} />;
  }
  return (
    <AdminLettersView
      page={page}
      filter={filter}
      userId={userId}
      letterId={letterId}
      timeZone={timeZone}
    />
  );
}
