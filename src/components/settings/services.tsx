'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import {
  confirmTwoStepAction,
  disableTwoStepAction,
  startTwoStepAction,
  type TwoStepResult,
} from '@/features/auth/server/two-step';
import {
  startTelegramLoginAction,
  testTelegramAction,
  unlinkTelegramAction,
  verifyTelegramCodeAction,
  type TelegramActionResult,
  type TelegramStartResult,
} from '@/features/auth/server/telegram-actions';
import {
  changeEmailAction,
  deleteAccountAction,
  updateSettingsAction,
  type SettingsPatch,
  type SettingsResult,
} from '@/features/profiles/server/actions';

/**
 * What the settings pages (D7, D8) ask of the outside world: the Server
 * Actions in the app, an in-memory stand-in in the dev fixture.
 */
export interface SettingsServices {
  update(patch: SettingsPatch): Promise<SettingsResult>;
  changeEmail(email: string): Promise<SettingsResult>;
  deleteAccount(phrase: string): Promise<SettingsResult>;
  startTwoStep(): Promise<TwoStepResult<{ factorId: string; uri: string; secret: string }>>;
  confirmTwoStep(factorId: string, code: string): Promise<TwoStepResult>;
  disableTwoStep(code: string): Promise<TwoStepResult>;
  /** Linking, step 1: the phone number; answers with the link to the bot. */
  startTelegramLink(phone: string): Promise<TelegramStartResult>;
  /** Linking, step 2: the code the bot sent. */
  verifyTelegramCode(code: string): Promise<TelegramActionResult>;
  unlinkTelegram(): Promise<TelegramActionResult>;
  /** Sends a test message through the bot. */
  testTelegram(): Promise<TelegramActionResult>;
  /** Address of the export download (D8 "Hammasini yuklab olish"). */
  exportUrl: string;
  refresh(): void;
}

const Context = createContext<SettingsServices | null>(null);

export function SettingsServicesProvider({
  value,
  children,
}: {
  value: SettingsServices;
  children: ReactNode;
}) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSettingsServices(): SettingsServices {
  const value = useContext(Context);
  if (!value) throw new Error('useSettingsServices must be used inside SettingsServicesProvider');
  return value;
}

const failed = { ok: false as const, code: 'generic' as const };

export function LiveSettingsServices({ children }: { children: ReactNode }) {
  const router = useRouter();
  const value = useMemo<SettingsServices>(
    () => ({
      update: (patch) => updateSettingsAction(patch).catch(() => failed),
      changeEmail: (email) => changeEmailAction(email).catch(() => failed),
      deleteAccount: (phrase) => deleteAccountAction(phrase),
      startTwoStep: () => startTwoStepAction().catch(() => failed),
      confirmTwoStep: (id, code) => confirmTwoStepAction(id, code).catch(() => failed),
      disableTwoStep: (code) => disableTwoStepAction(code).catch(() => failed),
      startTelegramLink: (phone) => startTelegramLoginAction('link', phone).catch(() => failed),
      verifyTelegramCode: (code) => verifyTelegramCodeAction(code).catch(() => failed),
      unlinkTelegram: () => unlinkTelegramAction().catch(() => failed),
      testTelegram: () => testTelegramAction().catch(() => failed),
      exportUrl: '/api/account/export',
      refresh: () => router.refresh(),
    }),
    [router],
  );
  return <SettingsServicesProvider value={value}>{children}</SettingsServicesProvider>;
}
