import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { LetterDetailView } from '@/components/dashboard/letter-detail-view';
import { letterDetailRoute } from '@/config/routes';
import { getLetterDetail } from '@/features/dashboard/server/queries';
import { getOwnProfile } from '@/features/profiles/server/queries';
import { analyticsLevelOf } from '@/features/profiles/settings';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';
import { safeTimeZone } from '@/lib/utils/time';

type Params = Promise<{ locale: string; letterId: string }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const { letterId } = await params;
  const t = await getTranslations({ locale, namespace: 'dashboard' });
  // The title stays generic: a letter's words never go into page metadata.
  return pageMetadata({
    locale,
    path: letterDetailRoute(UUID.test(letterId) ? letterId : 'x'),
    title: t('eyebrow.detail'),
    noIndex: true,
  });
}

/** D6 · one letter and what its recipient did. Someone else's letter is simply not found. */
export default async function LetterDetailPage({ params }: { params: Params }) {
  const locale = await resolveLocaleParam(params);
  const { letterId } = await params;
  if (!UUID.test(letterId)) notFound();
  const user = await requireUser(
    locale,
    getPathname({ href: letterDetailRoute(letterId), locale }),
  );
  const now = new Date();
  const [detail, profile] = await Promise.all([
    getLetterDetail(letterId, now),
    getOwnProfile(user.id),
  ]);
  if (!detail) notFound();

  return (
    <LetterDetailView
      detail={detail}
      now={now}
      timeZone={safeTimeZone(profile?.timezone)}
      analyticsLevel={analyticsLevelOf(profile?.analytics_level)}
    />
  );
}
