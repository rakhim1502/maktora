'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState, type ReactNode } from 'react';
import { DeskHeader, DeskPage } from '@/components/dashboard/page-header';
import { SettingsServicesProvider, type SettingsServices } from '@/components/settings/services';
import { AccountSettingsView, PrivacySettingsView } from '@/components/settings/settings-views';
import { letterState, type LetterTab } from '@/features/dashboard/model';
import {
  fixtureCounts,
  fixtureDetail,
  fixtureLatestReply,
  fixtureOverview,
  fixturePage,
  fixtureSettings,
  FIXTURE_OPENED_ID,
  type FixtureDesk,
  type FixtureLetter,
} from '@/features/dashboard/fixtures';
import { ArchiveView } from './archive-view';
import { DashNav } from './dash-nav';
import { LetterDetailView } from './letter-detail-view';
import { LettersListView } from './list-view';
import { DashboardServicesProvider, type DashboardServices } from './services';

/**
 * DEVELOPMENT FIXTURE — the desk over made-up letters held in memory, with
 * every action working on them (revoke, archive, delete…). Used by
 * /dev/dashboard for design review and end-to-end tests; the real desk is
 * the (dashboard) routes, which read and change only the user's own rows.
 */

export type DemoDeskView =
  | { kind: 'archive' }
  | { kind: 'list'; tab: LetterTab; q: string; page: number }
  | { kind: 'detail'; id: string | null }
  | { kind: 'account' }
  | { kind: 'privacy' };

const ZONE = 'Asia/Tashkent';
const pause = () => new Promise((resolve) => setTimeout(resolve, 150));

export function DemoDesk({ desk, view }: { desk: FixtureDesk; view: DemoDeskView }) {
  const locale = useLocale() as 'uz' | 'en';
  const t = useTranslations('dashboard');
  const tSettings = useTranslations('settings');
  const now = useMemo(() => new Date(desk.now), [desk.now]);
  const [letters, setLetters] = useState<FixtureLetter[]>(desk.letters);
  const counts = fixtureCounts(letters);

  const dashboard = useMemo<DashboardServices>(() => {
    const change = (id: string, patch: (l: FixtureLetter) => Partial<FixtureLetter>) =>
      setLetters((all) => all.map((l) => (l.id === id ? { ...l, ...patch(l) } : l)));
    const link = () => `${window.location.origin}/dev/letter/open`;
    return {
      copyLink: async () => {
        await pause();
        return { ok: true, url: link() };
      },
      revoke: async (id) => {
        await pause();
        change(id, () => ({ state: 'revoked', revokedAt: new Date().toISOString() }));
        return { ok: true };
      },
      regenerate: async (id) => {
        await pause();
        change(id, (l) => ({
          revokedAt: null,
          state: letterState(
            {
              status: 'published',
              scheduledAt: l.scheduledAt,
              firstOpenedAt: l.firstOpenedAt,
              expiresAt: l.expiresAt,
            },
            new Date(),
          ),
        }));
        return { ok: true, url: link() };
      },
      setArchived: async (id, archived) => {
        await pause();
        change(id, () => ({ archived }));
        return { ok: true };
      },
      remove: async (id) => {
        await pause();
        setLetters((all) => all.filter((l) => l.id !== id));
        return { ok: true };
      },
      duplicate: async (id) => {
        await pause();
        const copy = crypto.randomUUID();
        setLetters((all) => {
          const source = all.find((l) => l.id === id);
          if (!source) return all;
          return [
            {
              ...source,
              id: copy,
              state: 'draft',
              currentStep: 3,
              scheduledAt: null,
              publishedAt: null,
              firstOpenedAt: null,
              deliveredAt: null,
              revokedAt: null,
              archived: false,
              lock: 'none',
              reaction: null,
              replied: false,
              readToEnd: null,
              readSeconds: null,
              updatedAt: new Date().toISOString(),
            },
            ...all,
          ];
        });
        return { ok: true, id: copy };
      },
      refresh: () => {},
    };
  }, []);

  const settingsServices = useMemo<SettingsServices>(
    () => ({
      update: async () => {
        await pause();
        return { ok: true };
      },
      changeEmail: async () => {
        await pause();
        return { ok: true };
      },
      deleteAccount: async () => {
        await pause();
        return { ok: false, code: 'unavailable' };
      },
      startTwoStep: async () => {
        await pause();
        return {
          ok: true,
          factorId: 'dev-factor',
          secret: 'JBSWY3DPEHPK3PXP',
          uri: 'otpauth://totp/Maktora:rustam@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Maktora',
        };
      },
      confirmTwoStep: async (_id, code) => {
        await pause();
        return code === '123456' ? { ok: true } : { ok: false, code: 'invalidCode' };
      },
      disableTwoStep: async (code) => {
        await pause();
        return code === '123456' ? { ok: true } : { ok: false, code: 'invalidCode' };
      },
      startTelegramLink: async () => {
        await pause();
        return { ok: true, botUrl: 'https://t.me/maktora_bot?start=demo' };
      },
      verifyTelegramCode: async (code) => {
        await pause();
        return code.trim() === '123456' ? { ok: true } : { ok: false, code: 'invalidCode' };
      },
      unlinkTelegram: async () => {
        await pause();
        return { ok: true };
      },
      testTelegram: async () => {
        await pause();
        return { ok: true };
      },
      exportUrl: '/api/dev/export',
      refresh: () => {},
    }),
    [],
  );

  const settings = fixtureSettings();
  let page: ReactNode;
  switch (view.kind) {
    case 'archive':
      page = (
        <ArchiveView
          overview={fixtureOverview(letters)}
          name={settings.displayName}
          now={now}
          timeZone={ZONE}
        />
      );
      break;
    case 'list':
      page = (
        <LettersListView
          tab={view.tab}
          counts={counts}
          page={fixturePage(letters, view.tab, view.q, view.page)}
          q={view.q}
          now={now}
          timeZone={ZONE}
          latestReply={
            view.tab === 'opened' && !view.q ? fixtureLatestReply(letters, locale) : null
          }
        />
      );
      break;
    case 'detail': {
      const letter = letters.find((l) => l.id === (view.id ?? FIXTURE_OPENED_ID));
      page = letter ? (
        <LetterDetailView
          detail={fixtureDetail(letter, locale)}
          now={now}
          timeZone={ZONE}
          analyticsLevel="full"
        />
      ) : (
        <DeskPage>
          <DeskHeader eyebrow={t('eyebrow.letters')} title={t('analyticsEmpty.title')} />
        </DeskPage>
      );
      break;
    }
    case 'account':
      page = (
        <DeskPage>
          <DeskHeader eyebrow={t('eyebrow.you')} title={tSettings('account.title')} />
          <AccountSettingsView
            settings={settings}
            plan={{ label: 'maktubdosh', source: 'subscription', unusedCredits: 0 }}
            planRenewsOn={null}
          />
        </DeskPage>
      );
      break;
    case 'privacy':
      page = (
        <DeskPage>
          <DeskHeader eyebrow={t('eyebrow.you')} title={tSettings('privacy.title')} />
          <PrivacySettingsView settings={settings} />
        </DeskPage>
      );
      break;
  }

  return (
    <div className="min-h-dvh bg-ivory grain studio:grid studio:grid-cols-[248px_minmax(0,1fr)]">
      <DashNav
        name={settings.displayName}
        email={settings.email}
        plan="maktubdosh"
        counts={{
          all: counts.all,
          drafts: counts.drafts,
          scheduled: counts.scheduled,
          opened: counts.opened,
        }}
      />
      <main id="main" className="min-w-0">
        <DashboardServicesProvider value={dashboard}>
          <SettingsServicesProvider value={settingsServices}>{page}</SettingsServicesProvider>
        </DashboardServicesProvider>
      </main>
    </div>
  );
}
