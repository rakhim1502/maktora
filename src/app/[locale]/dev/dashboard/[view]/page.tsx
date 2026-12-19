import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DemoDesk, type DemoDeskView } from '@/components/dashboard/demo-desk';
import { cleanSearch, isLetterTab, parsePage } from '@/features/dashboard/model';
import { fixtureDesk } from '@/features/dashboard/fixtures';
import { resolveLocaleParam } from '@/i18n/params';
import { areDevRoutesEnabled } from '@/lib/env';

// Evaluated per request so ENABLE_DEV_ROUTES is read at runtime.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Desk demo',
  robots: { index: false, follow: false },
};

/**
 * /dev/dashboard/[view]: every desk screen over made-up letters (development
 * fixture). Views: archive, a list tab (all, drafts, scheduled, sealed,
 * opened, archived; ?q= and ?page=), detail (?id=), account, privacy.
 */
export default async function DevDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; view: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await resolveLocaleParam(params);
  const { view: name } = await params;
  if (!areDevRoutesEnabled()) notFound();
  const query = await searchParams;

  let view: DemoDeskView;
  if (name === 'archive' || name === 'account' || name === 'privacy') view = { kind: name };
  else if (name === 'detail')
    view = { kind: 'detail', id: typeof query.id === 'string' ? query.id : null };
  else if (isLetterTab(name))
    view = { kind: 'list', tab: name, q: cleanSearch(query.q), page: parsePage(query.page) };
  else notFound();

  return <DemoDesk desk={fixtureDesk(locale)} view={view} />;
}
