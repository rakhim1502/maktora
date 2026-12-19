'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { DashboardResult } from '@/features/dashboard/server/actions';

/**
 * What the dashboard's buttons ask of the outside world. In the app these
 * are the Server Actions (live-services.tsx); the dev fixture uses an
 * in-memory stand-in so every screen can be tested without a Supabase
 * project. The components never know which one they use.
 */
export interface DashboardServices {
  copyLink(letterId: string): Promise<DashboardResult<{ url: string }>>;
  revoke(letterId: string): Promise<DashboardResult>;
  regenerate(letterId: string): Promise<DashboardResult<{ url: string }>>;
  setArchived(letterId: string, archived: boolean): Promise<DashboardResult>;
  remove(letterId: string): Promise<DashboardResult>;
  duplicate(letterId: string): Promise<DashboardResult<{ id: string }>>;
  /** Shows fresh data after a change (router.refresh() in the app). */
  refresh(): void;
}

const Context = createContext<DashboardServices | null>(null);

export function DashboardServicesProvider({
  value,
  children,
}: {
  value: DashboardServices;
  children: ReactNode;
}) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useDashboardServices(): DashboardServices {
  const value = useContext(Context);
  if (!value) throw new Error('useDashboardServices must be used inside DashboardServicesProvider');
  return value;
}
