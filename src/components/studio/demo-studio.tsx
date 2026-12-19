'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { blankDraft } from '@/features/letters/model';
import { dative } from '@/features/letters/names';
import { resolveTheme } from '@/features/letters/theme';
import { zonedToUtc } from '@/features/letters/schedule';
import { memoryPersistence, restoreMemoryDraft } from './memory-persistence';
import { SentView } from './sent/sent-view';
import { StudioChrome } from './studio-chrome';
import { StudioProvider, useStudio } from './studio-provider';

/** A fixed id so the demo's localStorage backup survives reloads, like a real draft. */
const DEMO_ID = '00000000-0000-4000-8000-00000000d3e0';
const DEMO_PAGE_ID = '00000000-0000-4000-8000-00000000d3e1';

/**
 * The studio with in-memory persistence: a development fixture for seeing
 * and testing every step without Supabase. Only served when dev routes are
 * enabled; a banner says that nothing is saved or sent.
 */
const DEMO_STORE = 'maktora:demo-studio';
const noop = () => () => {};

/**
 * The studio with in-memory persistence: a development fixture for seeing
 * and testing every step without Supabase. Only served when dev routes are
 * enabled; a banner says that nothing is saved to a server or sent. Rendered
 * in the browser only, because its "server" lives in this tab's storage.
 */
export function DemoStudio({ children }: { children: ReactNode }) {
  const inBrowser = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return inBrowser ? <DemoStudioInBrowser>{children}</DemoStudioInBrowser> : null;
}

function DemoStudioInBrowser({ children }: { children: ReactNode }) {
  const [base] = useState(() =>
    blankDraft(DEMO_ID, { pages: [{ id: DEMO_PAGE_ID, content: { type: 'doc', content: [] } }] }),
  );
  const [initial] = useState(() => restoreMemoryDraft(base, DEMO_STORE));
  const [persistence] = useState(() =>
    memoryPersistence({ latencyMs: 60, storageKey: DEMO_STORE, initial: base }),
  );
  return (
    <StudioProvider
      initial={initial}
      author={{ displayName: 'Amir', timeZone: 'Asia/Tashkent' }}
      limits={{
        lettersPerPeriod: null,
        photosPerLetter: 20,
        voiceNoteSeconds: 120,
        film: true,
        hiddenPage: true,
        locksAndScheduling: true,
        atelierTemplates: true,
        analytics: true,
        linkLifetimeDays: null,
      }}
      canPublish
      persistence={persistence}
    >
      <p
        role="note"
        className="m-0 bg-warning-wash px-4 py-2 text-center text-[12px] text-ink"
        data-testid="demo-banner"
      >
        Demo studio · development fixture · nothing is saved to a server or sent
      </p>
      <StudioChrome base="/dev/studio" exitHref="/dev/components">
        {children}
      </StudioChrome>
    </StudioProvider>
  );
}

/** S10 for the demo: the letter's link is a placeholder, clearly not a real one. */
export function DemoSent() {
  const t = useTranslations('studio');
  const locale = useLocale();
  const { draft } = useStudio();
  const name = draft.recipientName?.trim() || '—';
  const to = locale === 'uz' ? dative(name) : name;
  const opensAt = draft.schedule ? zonedToUtc(draft.schedule, draft.schedule.timeZone) : null;
  return (
    <SentView
      delivery="link"
      archiveHref="/dev/components"
      createHref="/dev/studio/occasion"
      letter={{
        recipientName: name,
        to,
        addressee: t('addressee', { to }),
        url: 'https://example.invalid/letter/demo-not-a-real-link',
        opensAt: opensAt?.toISOString() ?? null,
        // Client-only page: the browser clock is the only clock here.
        // eslint-disable-next-line react-hooks/purity
        scheduled: opensAt !== null && opensAt.getTime() > Date.now(),
        timeZone: draft.schedule?.timeZone ?? 'Asia/Tashkent',
        theme: resolveTheme(draft.templateSlug, draft.theme, draft.recipientName),
      }}
    />
  );
}
