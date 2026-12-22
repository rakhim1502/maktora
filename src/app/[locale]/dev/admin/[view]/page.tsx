import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DemoAdmin, type DemoAdminView } from '@/components/admin/demo-admin';
import { TwoStepNotice } from '@/components/admin/two-step-notice';
import { adminFixture, FIXTURE_ACCOUNT_ID } from '@/features/admin/fixtures';
import { cleanAccountSearch, parseLetterFilter } from '@/features/admin/model';
import { parsePage } from '@/features/dashboard/model';
import { resolveLocaleParam } from '@/i18n/params';
import { areDevRoutesEnabled } from '@/lib/env';

// Evaluated per request so ENABLE_DEV_ROUTES is read at runtime.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin demo',
  robots: { index: false, follow: false },
};

/**
 * /dev/admin/[view]: the admin panel over made-up data (development fixture).
 * Views: overview, users (?q=, ?page=), user (?id=), letters (?filter=,
 * ?user=, ?id=, ?page=), log, two-step.
 */
export default async function DevAdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; view: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await resolveLocaleParam(params);
  const { view: name } = await params;
  if (!areDevRoutesEnabled()) notFound();
  const query = await searchParams;
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

  if (name === 'two-step') {
    return (
      <main id="main" className="min-h-dvh bg-ivory grain">
        <TwoStepNotice />
      </main>
    );
  }
  const page = parsePage(query.page);
  let view: DemoAdminView;
  if (name === 'overview' || name === 'log') view = { kind: name };
  else if (name === 'users') view = { kind: 'users', q: cleanAccountSearch(query.q), page };
  else if (name === 'user') view = { kind: 'user', id: text(query.id) ?? FIXTURE_ACCOUNT_ID };
  else if (name === 'letters')
    view = {
      kind: 'letters',
      filter: parseLetterFilter(query.filter),
      user: text(query.user),
      id: text(query.id),
      page,
    };
  else notFound();

  return <DemoAdmin fixture={adminFixture()} view={view} />;
}
