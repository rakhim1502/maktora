'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/ui/toast';
import type { AdminResult, PlanInput } from '@/features/admin/server/actions';

/**
 * What the panel's buttons ask of the outside world: the Server Actions in the
 * app (live-services.tsx), an in-memory stand-in in the dev fixture
 * (demo-admin.tsx). The components never know which one they use.
 */
export interface AdminServices {
  setBlocked(userId: string, blocked: boolean): Promise<AdminResult>;
  grantLetter(userId: string): Promise<AdminResult>;
  setPlan(userId: string, input: PlanInput): Promise<AdminResult>;
  endPlan(userId: string): Promise<AdminResult>;
  closeLetter(letterId: string): Promise<AdminResult>;
  allowLetter(letterId: string): Promise<AdminResult>;
  findLetter(link: string): Promise<AdminResult<{ id: string }>>;
  /** Shows one letter in the list. */
  showLetter(letterId: string): void;
  /** Shows fresh data after a change (router.refresh() in the app). */
  refresh(): void;
}

const Context = createContext<AdminServices | null>(null);

export function AdminServicesProvider({
  value,
  children,
}: {
  value: AdminServices;
  children: ReactNode;
}) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAdminServices(): AdminServices {
  const value = useContext(Context);
  if (!value) throw new Error('useAdminServices must be used inside AdminServicesProvider');
  return value;
}

/** Runs one change: busy state, then a toast saying what happened, then fresh data. */
export function useAdminRunner() {
  const t = useTranslations('admin');
  const { toast } = useToast();
  const services = useAdminServices();
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<AdminResult>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      toast({ message: result.ok ? done : t(`errors.${result.code}`) });
      if (result.ok) services.refresh();
    } finally {
      setBusy(false);
    }
  };
  return { busy, run, services };
}
