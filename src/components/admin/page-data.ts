import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getAdminAccess } from '@/features/admin/server/access';
import { getOwnProfile } from '@/features/profiles/server/queries';
import type { Locale } from '@/i18n/routing';
import { pageMetadata } from '@/lib/seo/page-metadata';
import { safeTimeZone } from '@/lib/utils/time';

/** The panel's tab title, for admins only: to others the page does not exist, title included. */
export async function adminMetadata(locale: Locale, path: string): Promise<Metadata> {
  const { state } = await getAdminAccess();
  if (state !== 'allowed' && state !== 'twoStepRequired') {
    return { robots: { index: false, follow: false } };
  }
  const t = await getTranslations({ locale, namespace: 'admin' });
  return pageMetadata({ locale, path, title: t('metaTitle'), noIndex: true });
}

/** The panel counts days and shows times in the admin's own time zone. */
export async function adminTimeZone(userId: string): Promise<string> {
  const profile = await getOwnProfile(userId);
  return safeTimeZone(profile?.timezone);
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export type AdminSearchParams = Promise<Record<string, string | string[] | undefined>>;
