import { realEmail } from '@/features/auth/telegram-identity';
import type { ReactNode } from 'react';
import { DashNav } from '@/components/dashboard/dash-nav';
import { LiveDashboardServices } from '@/components/dashboard/live-services';
import { getLetterCounts } from '@/features/dashboard/server/queries';
import { getEntitlements } from '@/features/billing/server/entitlements';
import { getOwnProfile } from '@/features/profiles/server/queries';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { ClientMessages } from '@/i18n/client-messages';
import { requireUser } from '@/lib/auth/session';

// Always per request and per user: never a prerendered copy of a private page
// (also what the Content-Security-Policy's nonce needs).
export const dynamic = 'force-dynamic';

/**
 * The desk (signed-in area): DashNav beside the page. Every page below this
 * layout also verifies the user itself; a layout alone is not a guard, as it
 * is not re-run on every navigation.
 */
export default async function DashboardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: LocaleParams;
}) {
  const locale = await resolveLocaleParam(params);
  const user = await requireUser(locale, getPathname({ href: '/dashboard', locale }));
  const [profile, entitlements, counts] = await Promise.all([
    getOwnProfile(user.id),
    getEntitlements(),
    getLetterCounts(),
  ]);

  return (
    <ClientMessages group="desk">
      <div className="min-h-dvh bg-ivory grain studio:grid studio:grid-cols-[248px_minmax(0,1fr)]">
        <DashNav
          name={profile?.display_name ?? null}
          email={realEmail(user.email)}
          plan={entitlements.label}
          counts={{
            all: counts.all,
            drafts: counts.drafts,
            scheduled: counts.scheduled,
            opened: counts.opened,
          }}
        />
        <main id="main" className="min-w-0">
          <LiveDashboardServices>{children}</LiveDashboardServices>
        </main>
      </div>
    </ClientMessages>
  );
}
