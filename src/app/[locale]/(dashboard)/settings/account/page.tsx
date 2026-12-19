import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DeskHeader, DeskPage } from '@/components/dashboard/page-header';
import { LiveSettingsServices } from '@/components/settings/services';
import { AccountSettingsView } from '@/components/settings/settings-views';
import { dashboardRoutes } from '@/config/routes';
import { getEntitlements } from '@/features/billing/server/entitlements';
import { getAccountSettings } from '@/features/profiles/server/settings';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'settings.account' });
  return pageMetadata({
    locale,
    path: dashboardRoutes.account,
    title: t('metaTitle'),
    noIndex: true,
  });
}

/** D7 · Hisob: profile, signature, notifications and plan. */
export default async function AccountPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const user = await requireUser(locale, getPathname({ href: dashboardRoutes.account, locale }));
  const [settings, entitlements] = await Promise.all([
    getAccountSettings(user.id),
    getEntitlements(),
  ]);
  if (!settings) notFound();
  const t = await getTranslations({ locale, namespace: 'dashboard' });
  const tAccount = await getTranslations({ locale, namespace: 'settings.account' });

  return (
    <DeskPage>
      <DeskHeader eyebrow={t('eyebrow.you')} title={tAccount('title')} />
      <LiveSettingsServices>
        <AccountSettingsView
          settings={settings}
          plan={{
            label: entitlements.label,
            source: entitlements.source,
            unusedCredits: entitlements.unusedCredits,
          }}
          planRenewsOn={null}
        />
      </LiveSettingsServices>
    </DeskPage>
  );
}
