'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
  FIXTURE_REPORTED_ID,
  fixtureAccounts,
  fixtureLetters,
  type AdminFixture,
} from '@/features/admin/fixtures';
import {
  planEnd,
  tokenFromLink,
  type AdminAccount,
  type AdminActionKind,
  type AdminLetter,
  type AdminLogEntry,
  type AdminPlan,
  type LetterFilter,
} from '@/features/admin/model';
import { AccountView } from './account-view';
import { AccountsView } from './accounts-view';
import { AdminNav } from './admin-nav';
import { AdminLettersView } from './letters-view';
import { LogView } from './log-view';
import { OverviewView } from './overview-view';
import { AdminServicesProvider, type AdminServices } from './services';

/**
 * DEVELOPMENT FIXTURE — the panel over made-up data held in memory, with every
 * action working on it. The real panel is the (admin) routes.
 */
export type DemoAdminView =
  | { kind: 'overview' }
  | { kind: 'users'; q: string; page: number }
  | { kind: 'user'; id: string }
  | { kind: 'letters'; filter: LetterFilter; user?: string; id?: string; page: number }
  | { kind: 'log' };

const ZONE = 'Asia/Tashkent';
const pause = () => new Promise((resolve) => setTimeout(resolve, 150));

export function DemoAdmin({ fixture, view }: { fixture: AdminFixture; view: DemoAdminView }) {
  const now = useMemo(() => new Date(fixture.now), [fixture.now]);
  const [accounts, setAccounts] = useState(fixture.accounts);
  const [letters, setLetters] = useState(fixture.letters);
  const [log, setLog] = useState(fixture.log);
  const [found, setFound] = useState<string | null>(null);

  const services = useMemo<AdminServices>(() => {
    const record = (action: AdminActionKind, target: Partial<AdminLogEntry>) =>
      setLog((all) => [
        {
          id: crypto.randomUUID(),
          action,
          at: new Date().toISOString(),
          targetUser: null,
          targetLetter: null,
          plan: null,
          ...target,
        },
        ...all,
      ]);
    const account = (id: string, patch: (a: AdminAccount) => Partial<AdminAccount>) =>
      setAccounts((all) => all.map((a) => (a.id === id ? { ...a, ...patch(a) } : a)));
    const letter = (id: string, patch: Partial<AdminLetter>) =>
      setLetters((all) => all.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    return {
      setBlocked: async (id, blocked) => {
        await pause();
        account(id, () => ({ blocked }));
        record(blocked ? 'block_account' : 'unblock_account', { targetUser: id });
        return { ok: true };
      },
      grantLetter: async (id) => {
        await pause();
        account(id, (a) => ({ unusedLetters: a.unusedLetters + 1 }));
        record('grant_letter', { targetUser: id });
        return { ok: true };
      },
      setPlan: async (id, { plan, months }) => {
        await pause();
        account(id, () => ({
          plan: { id: plan as AdminPlan, until: planEnd(months, new Date()), fromPanel: true },
        }));
        record('set_plan', { targetUser: id, plan: plan as AdminPlan });
        return { ok: true };
      },
      endPlan: async (id) => {
        await pause();
        account(id, () => ({ plan: null }));
        record('end_plan', { targetUser: id });
        return { ok: true };
      },
      closeLetter: async (id) => {
        await pause();
        letter(id, { closed: true, state: 'revoked' });
        record('close_letter', { targetLetter: id });
        return { ok: true };
      },
      allowLetter: async (id) => {
        await pause();
        letter(id, { closed: false });
        record('allow_letter', { targetLetter: id });
        return { ok: true };
      },
      findLetter: async (link) => {
        await pause();
        return tokenFromLink(link)
          ? { ok: true, id: FIXTURE_REPORTED_ID }
          : { ok: false, code: 'invalid' };
      },
      showLetter: setFound,
      refresh: () => {},
    };
  }, []);

  let page: ReactNode = null;
  switch (view.kind) {
    case 'overview':
      page = (
        <OverviewView
          overview={fixture.overview}
          system={fixture.system}
          now={now}
          timeZone={ZONE}
        />
      );
      break;
    case 'users':
      page = (
        <AccountsView
          page={fixtureAccounts(accounts, view.q, view.page)}
          q={view.q}
          timeZone={ZONE}
        />
      );
      break;
    case 'user': {
      const account = accounts.find((a) => a.id === view.id);
      page = account ? (
        <AccountView
          account={account}
          letters={fixtureLetters(letters, { filter: 'all', owner: account.id, page: 1 })}
          isSelf={account.id === fixture.selfId}
          timeZone={ZONE}
        />
      ) : null;
      break;
    }
    case 'letters': {
      const id = found ?? view.id;
      page = (
        <AdminLettersView
          page={fixtureLetters(letters, {
            filter: id ? 'all' : view.filter,
            owner: id ? undefined : view.user,
            letter: id,
            page: id ? 1 : view.page,
          })}
          filter={view.filter}
          userId={id ? undefined : view.user}
          letterId={id}
          timeZone={ZONE}
        />
      );
      break;
    }
    case 'log':
      page = <LogView entries={log} timeZone={ZONE} />;
      break;
  }

  return (
    <div className="min-h-dvh bg-ivory grain studio:grid studio:grid-cols-[248px_minmax(0,1fr)]">
      <AdminNav />
      <main id="main" className="min-w-0">
        <AdminServicesProvider value={services}>{page}</AdminServicesProvider>
      </main>
    </div>
  );
}
