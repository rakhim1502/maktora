'use client';

import { useMemo, type ReactNode } from 'react';
import { adminRoutes } from '@/config/routes';
import {
  allowLetterAction,
  closeLetterAction,
  endPlanAction,
  findLetterAction,
  grantLetterAction,
  setBlockedAction,
  setPlanAction,
} from '@/features/admin/server/actions';
import { useRouter } from '@/i18n/navigation';
import { AdminServicesProvider, type AdminServices } from './services';

const failed = { ok: false as const, code: 'generic' as const };

/** The panel wired to its Server Actions. A network failure reads as "generic". */
export function LiveAdminServices({ children }: { children: ReactNode }) {
  const router = useRouter();
  const value = useMemo<AdminServices>(
    () => ({
      setBlocked: (id, blocked) => setBlockedAction(id, blocked).catch(() => failed),
      grantLetter: (id) => grantLetterAction(id).catch(() => failed),
      setPlan: (id, input) => setPlanAction(id, input).catch(() => failed),
      endPlan: (id) => endPlanAction(id).catch(() => failed),
      closeLetter: (id) => closeLetterAction(id).catch(() => failed),
      allowLetter: (id) => allowLetterAction(id).catch(() => failed),
      findLetter: (link) => findLetterAction(link).catch(() => failed),
      showLetter: (id) => router.push({ pathname: adminRoutes.letters, query: { id } }),
      refresh: () => router.refresh(),
    }),
    [router],
  );
  return <AdminServicesProvider value={value}>{children}</AdminServicesProvider>;
}
