import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NewLetterStudio } from '@/components/studio/new-letter-studio';
import { routes } from '@/config/routes';
import { getEntitlements } from '@/features/billing/server/entitlements';
import { templateBySlug } from '@/features/letters/theme';
import { getOwnProfile } from '@/features/profiles/server/queries';
import { WAX_KEYS } from '@/features/templates/wax';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';
import { safeTimeZone } from '@/lib/utils/time';
import { analyticsLevelOf } from '@/features/profiles/settings';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'studio' });
  return pageMetadata({ locale, path: routes.create, title: t('metaTitle'), noIndex: true });
}

/**
 * S01 for a new letter. `?template=` (from a template page) and `?wax=` set
 * the stationery the draft starts with; nothing is saved until the sender
 * chooses an occasion.
 */
export default async function CreatePage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: Promise<{ template?: string | string[]; wax?: string | string[] }>;
}) {
  const locale = await resolveLocaleParam(params);
  const query = await searchParams;
  const user = await requireUser(locale, getPathname({ href: routes.create, locale }));
  const [profile, entitlements] = await Promise.all([getOwnProfile(user.id), getEntitlements()]);

  const template =
    typeof query.template === 'string' ? templateBySlug(query.template).slug : undefined;
  const wax =
    typeof query.wax === 'string' && (WAX_KEYS as readonly string[]).includes(query.wax)
      ? query.wax
      : undefined;

  return (
    <NewLetterStudio
      author={{
        displayName: profile?.display_name ?? null,
        timeZone: safeTimeZone(profile?.timezone),
        signatureStyle: profile?.signature_style === 'serif' ? 'serif' : 'script',
        analyticsLevel: analyticsLevelOf(profile?.analytics_level),
      }}
      limits={entitlements.limits}
      canPublish={entitlements.canPublish}
      templateSlug={template}
      wax={wax}
    />
  );
}
