import type { Metadata } from 'next';
import { adminMetadata } from '@/components/admin/page-data';
import { TwoStepNotice } from '@/components/admin/two-step-notice';
import { adminRoutes } from '@/config/routes';
import { getAdminAccess, requireAdmin } from '@/features/admin/server/access';
import { redirect } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  return adminMetadata(await resolveLocaleParam(params), adminRoutes.twoStep);
}

/** Outside the panel's layout, which sends an admin without two-step sign-in here. */
export default async function AdminTwoStepPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const access = await getAdminAccess();
  if (access.state !== 'twoStepRequired') {
    await requireAdmin(locale);
    redirect({ href: adminRoutes.overview, locale });
  }
  return (
    <main id="main" className="min-h-dvh bg-ivory grain">
      <TwoStepNotice />
    </main>
  );
}
