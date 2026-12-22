import type { ReactNode } from 'react';
import { AdminNav } from '@/components/admin/admin-nav';
import { LiveAdminServices } from '@/components/admin/live-services';
import { requireAdmin } from '@/features/admin/server/access';
import { ClientMessages } from '@/i18n/client-messages';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';

// Always per request: never a prerendered copy (also what the CSP nonce needs).
export const dynamic = 'force-dynamic';

/**
 * The owner's admin panel. Every page below also calls requireAdmin itself,
 * and every action checks again: a layout alone is not a guard.
 */
export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: LocaleParams;
}) {
  const locale = await resolveLocaleParam(params);
  await requireAdmin(locale);
  return (
    <ClientMessages group="admin">
      <div className="min-h-dvh bg-ivory grain studio:grid studio:grid-cols-[248px_minmax(0,1fr)]">
        <AdminNav />
        <main id="main" className="min-w-0">
          <LiveAdminServices>{children}</LiveAdminServices>
        </main>
      </div>
    </ClientMessages>
  );
}
