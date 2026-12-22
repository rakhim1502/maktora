import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LogView } from '@/components/admin/log-view';
import { adminMetadata, adminTimeZone } from '@/components/admin/page-data';
import { SetupNeeded } from '@/components/admin/parts';
import { adminRoutes } from '@/config/routes';
import { requireAdmin } from '@/features/admin/server/access';
import { listAdminLog } from '@/features/admin/server/queries';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  return adminMetadata(await resolveLocaleParam(params), adminRoutes.log);
}

export default async function AdminLogPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const user = await requireAdmin(locale, adminRoutes.log);
  const [entries, timeZone] = await Promise.all([listAdminLog(), adminTimeZone(user.id)]);
  if (!entries) {
    const t = await getTranslations({ locale, namespace: 'admin' });
    return <SetupNeeded title={t('log.title')} />;
  }
  return <LogView entries={entries} timeZone={timeZone} />;
}
