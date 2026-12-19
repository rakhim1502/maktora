import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ArchiveView } from '@/components/dashboard/archive-view';
import { routes } from '@/config/routes';
import { getArchiveOverview } from '@/features/dashboard/server/queries';
import { getOwnProfile } from '@/features/profiles/server/queries';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';
import { safeTimeZone } from '@/lib/utils/time';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'dashboard' });
  return pageMetadata({ locale, path: routes.dashboard, title: t('metaTitle'), noIndex: true });
}

/** D1 · Arxiv: the next opening, what happened lately, the waiting draft and the shelf. */
export default async function ArchivePage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const user = await requireUser(locale, getPathname({ href: '/dashboard', locale }));
  const now = new Date();
  const [profile, overview] = await Promise.all([getOwnProfile(user.id), getArchiveOverview(now)]);

  return (
    <ArchiveView
      overview={overview}
      name={profile?.display_name ?? null}
      now={now}
      timeZone={safeTimeZone(profile?.timezone)}
    />
  );
}
