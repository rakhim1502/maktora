import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { StudioApp } from '@/components/studio/studio-app';
import { getEntitlements } from '@/features/billing/server/entitlements';
import { loadStudioDraft } from '@/features/letters/server/queries';
import { getOwnProfile } from '@/features/profiles/server/queries';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { safeTimeZone } from '@/lib/utils/time';
import { analyticsLevelOf } from '@/features/profiles/settings';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The studio for one letter. Mounted once for all its steps, so the draft,
 * its autosave queue and the preview survive moving between them. The draft
 * is read as the signed-in user (RLS): someone else's letter is "not found".
 */
export default async function LetterStudioLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; letterId: string }>;
}) {
  const locale = await resolveLocaleParam(params);
  const { letterId } = await params;
  if (!UUID.test(letterId)) notFound();
  const user = await requireUser(
    locale,
    getPathname({ href: `/create/${letterId}/occasion`, locale }),
  );

  const [draft, profile, entitlements] = await Promise.all([
    loadStudioDraft(letterId),
    getOwnProfile(user.id),
    getEntitlements(),
  ]);
  if (!draft) notFound();

  return (
    <StudioApp
      draft={draft}
      author={{
        displayName: profile?.display_name ?? null,
        timeZone: safeTimeZone(profile?.timezone),
        signatureStyle: profile?.signature_style === 'serif' ? 'serif' : 'script',
        analyticsLevel: analyticsLevelOf(profile?.analytics_level),
      }}
      limits={entitlements.limits}
      canPublish={entitlements.canPublish}
    >
      {children}
    </StudioApp>
  );
}
