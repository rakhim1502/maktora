import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DeskHeader, DeskPage } from '@/components/dashboard/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { dashboardRoutes, letterDetailRoute } from '@/config/routes';
import { latestOpenedLetterId } from '@/features/dashboard/server/queries';
import { getPathname, redirect } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'dashboard' });
  return pageMetadata({
    locale,
    path: dashboardRoutes.analytics,
    title: t('titles.analytics'),
    noIndex: true,
  });
}

/** "Statistika": the latest opened letter's details (D6), or a note that there are none yet. */
export default async function AnalyticsPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  await requireUser(locale, getPathname({ href: dashboardRoutes.analytics, locale }));
  const latest = await latestOpenedLetterId();
  if (latest) redirect({ href: letterDetailRoute(latest), locale });

  const t = await getTranslations({ locale, namespace: 'dashboard' });
  return (
    <DeskPage>
      <DeskHeader eyebrow={t('eyebrow.letters')} title={t('titles.analytics')} />
      <EmptyState
        className="py-12"
        title={t('analyticsEmpty.title')}
        body={t('analyticsEmpty.body')}
      />
    </DeskPage>
  );
}
