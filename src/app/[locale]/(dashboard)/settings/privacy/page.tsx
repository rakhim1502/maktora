import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DeskHeader, DeskPage } from '@/components/dashboard/page-header';
import { LiveSettingsServices } from '@/components/settings/services';
import { PrivacySettingsView } from '@/components/settings/settings-views';
import { dashboardRoutes } from '@/config/routes';
import { getAccountSettings } from '@/features/profiles/server/settings';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'settings.privacy' });
  return pageMetadata({
    locale,
    path: dashboardRoutes.privacy,
    title: t('metaTitle'),
    noIndex: true,
  });
}

/** D8 · Maxfiylik: what recipients and you see, keeping letters, security, leaving. */
export default async function PrivacyPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const user = await requireUser(locale, getPathname({ href: dashboardRoutes.privacy, locale }));
  const settings = await getAccountSettings(user.id);
  if (!settings) notFound();
  const t = await getTranslations({ locale, namespace: 'dashboard' });
  const tPrivacy = await getTranslations({ locale, namespace: 'settings.privacy' });

  return (
    <DeskPage>
      <DeskHeader eyebrow={t('eyebrow.you')} title={tPrivacy('title')} />
      <LiveSettingsServices>
        <PrivacySettingsView settings={settings} />
      </LiveSettingsServices>
    </DeskPage>
  );
}
