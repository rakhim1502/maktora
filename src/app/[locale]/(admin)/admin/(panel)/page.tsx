import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OverviewView } from '@/components/admin/overview-view';
import { adminMetadata, adminTimeZone } from '@/components/admin/page-data';
import { SetupNeeded } from '@/components/admin/parts';
import { adminRoutes } from '@/config/routes';
import { requireAdmin } from '@/features/admin/server/access';
import { getAdminOverview, getSystemStatus } from '@/features/admin/server/queries';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  return adminMetadata(await resolveLocaleParam(params), adminRoutes.overview);
}

export default async function AdminOverviewPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const user = await requireAdmin(locale);
  const timeZone = await adminTimeZone(user.id);
  const overview = await getAdminOverview(timeZone);
  if (!overview) {
    const t = await getTranslations({ locale, namespace: 'admin' });
    return <SetupNeeded title={t('overview.title')} />;
  }
  return (
    <OverviewView
      overview={overview}
      system={getSystemStatus()}
      now={new Date()}
      timeZone={timeZone}
    />
  );
}
