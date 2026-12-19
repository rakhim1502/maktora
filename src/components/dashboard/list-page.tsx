import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { letterTabRoutes } from '@/config/routes';
import { cleanSearch, parsePage, type LetterTab } from '@/features/dashboard/model';
import { getLatestReply, getLetterCounts, listLetters } from '@/features/dashboard/server/queries';
import { LETTER_OCCASIONS } from '@/features/letters/occasions';
import { getOwnProfile } from '@/features/profiles/server/queries';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import type { Locale } from '@/i18n/routing';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';
import { safeTimeZone } from '@/lib/utils/time';
import { LettersListView } from './list-view';

export type ListSearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function listMetadata(params: LocaleParams, tab: LetterTab): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'dashboard' });
  return pageMetadata({
    locale,
    path: letterTabRoutes[tab],
    title: t(`titles.${tab}`),
    noIndex: true,
  });
}

/** Occasion keys whose name (in this language) contains the search text. */
async function matchingOccasions(locale: Locale, q: string): Promise<string[]> {
  if (!q) return [];
  const t = await getTranslations({ locale, namespace: 'occasions' });
  const needle = q.toLocaleLowerCase(locale);
  return LETTER_OCCASIONS.filter((key) => t(key).toLocaleLowerCase(locale).includes(needle));
}

/** D2–D5 (and sealed, put away): loads one tab as the signed-in user and renders it. */
export async function LettersListPage({
  tab,
  params,
  searchParams,
}: {
  tab: LetterTab;
  params: LocaleParams;
  searchParams: ListSearchParams;
}) {
  const locale = await resolveLocaleParam(params);
  const user = await requireUser(locale, getPathname({ href: letterTabRoutes[tab], locale }));
  const query = await searchParams;
  const q = cleanSearch(query.q);
  const page = parsePage(query.page);
  const now = new Date();

  const [profile, counts, list, latestReply] = await Promise.all([
    getOwnProfile(user.id),
    getLetterCounts(now),
    matchingOccasions(locale, q).then((occasionKeys) =>
      listLetters({ tab, q, occasionKeys, page, now }),
    ),
    tab === 'opened' && !q ? getLatestReply() : Promise.resolve(null),
  ]);

  return (
    <LettersListView
      tab={tab}
      counts={counts}
      page={list}
      q={q}
      now={now}
      timeZone={safeTimeZone(profile?.timezone)}
      latestReply={latestReply}
    />
  );
}
