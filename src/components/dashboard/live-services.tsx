'use client';

import { useRouter } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';
import {
  copyLinkAction,
  deleteLetterAction,
  duplicateLetterAction,
  regenerateLinkAction,
  revokeLinkAction,
  setArchivedAction,
} from '@/features/dashboard/server/actions';
import { DashboardServicesProvider, type DashboardServices } from './services';

const failed = { ok: false as const, code: 'generic' as const };

/** The dashboard wired to its Server Actions. A network failure reads as "generic". */
export function LiveDashboardServices({ children }: { children: ReactNode }) {
  const router = useRouter();
  const value = useMemo<DashboardServices>(
    () => ({
      copyLink: (id) => copyLinkAction(id).catch(() => failed),
      revoke: (id) => revokeLinkAction(id).catch(() => failed),
      regenerate: (id) => regenerateLinkAction(id).catch(() => failed),
      setArchived: (id, archived) => setArchivedAction(id, archived).catch(() => failed),
      remove: (id) => deleteLetterAction(id).catch(() => failed),
      duplicate: (id) => duplicateLetterAction(id).catch(() => failed),
      refresh: () => router.refresh(),
    }),
    [router],
  );
  return <DashboardServicesProvider value={value}>{children}</DashboardServicesProvider>;
}
