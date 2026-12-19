'use client';

import { useSelectedLayoutSegment } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { routes } from '@/config/routes';
import {
  isStudioStep,
  nextStep,
  previousStep,
  stepNumber,
  type StudioStep,
} from '@/features/letters/steps';
import { useRouter } from '@/i18n/navigation';
import { LivePreview, type PreviewStage } from './live-preview';
import { useLetterNames } from './names';
import { SaveStatus } from './save-status';
import { StudioFrame } from './studio-frame';
import { useStudio } from './studio-provider';

/** What each step shapes, shown in the live preview beside it (E5). */
const PREVIEW_STAGE: Record<StudioStep, PreviewStage | null> = {
  occasion: 'arrival',
  recipient: 'envelope',
  letter: 'letter',
  media: 'gallery',
  theme: 'envelope',
  surprise: 'surprise',
  privacy: 'locked',
  preview: null,
  review: 'envelope',
};

interface StudioNav {
  /** "/create/<id>" in the app, "/dev/studio" in the demo. */
  base: string;
  hrefFor: (step: StudioStep | 'sent') => string;
  exitHref: string;
}

const NavContext = createContext<StudioNav | null>(null);

export function useStudioNav(): StudioNav & {
  back: (step: StudioStep) => string | null;
  next: (step: StudioStep) => string | null;
} {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useStudioNav must be used inside <StudioChrome>.');
  return {
    ...nav,
    back: (step) => {
      const s = previousStep(step);
      return s ? nav.hrefFor(s) : null;
    },
    next: (step) => {
      const s = nextStep(step);
      return s ? nav.hrefFor(s) : null;
    },
  };
}

/**
 * The studio's connected frame, mounted once in the letter's layout so the
 * draft, its autosave and the preview device survive moving between steps.
 * The step comes from the URL segment; "sent" (S10) has no frame.
 */
export function StudioChrome({
  base,
  exitHref = routes.dashboard,
  children,
}: {
  base: string;
  exitHref?: string;
  children: ReactNode;
}) {
  const segment = useSelectedLayoutSegment();
  const t = useTranslations('studio');
  const router = useRouter();
  const { draft, edit, flush, readOnly } = useStudio();
  const { title } = useLetterNames();
  const [leaving, setLeaving] = useState(false);

  const nav: StudioNav = {
    base,
    hrefFor: (step) => `${base}/${step}`,
    exitHref,
  };

  const step: StudioStep | null = segment && isStudioStep(segment) ? segment : null;
  const n = step ? stepNumber(step) : 0;

  // Remember how far the sender has come (the rail's ticks, "continue" links).
  useEffect(() => {
    if (step && !readOnly && n > draft.currentStep) edit({ currentStep: n });
  }, [step, n, draft.currentStep, edit, readOnly]);

  if (!step) {
    return <NavContext.Provider value={nav}>{children}</NavContext.Provider>;
  }

  const exit = async () => {
    setLeaving(true);
    await flush();
    router.push(exitHref);
  };

  const exitLink = (
    <button
      type="button"
      onClick={exit}
      disabled={leaving}
      className="flex min-h-11 shrink-0 cursor-pointer items-center border-0 bg-transparent p-0 font-sans text-[14px] text-ink underline underline-offset-4 disabled:cursor-progress"
    >
      {t('exit')}
    </button>
  );
  const railExit = (
    <button
      type="button"
      onClick={exit}
      disabled={leaving}
      className="flex min-h-11 cursor-pointer items-center self-start border-0 bg-transparent p-0 font-sans text-[14px] font-medium text-ink underline underline-offset-4 disabled:cursor-progress"
    >
      {t('rail.saveAndExit')}
    </button>
  );

  const stage = PREVIEW_STAGE[step];
  const previewStage: PreviewStage | null =
    step === 'surprise' && !draft.surprise
      ? 'letter'
      : step === 'privacy' && draft.lock.type === 'none' && !draft.schedule
        ? 'envelope'
        : stage;

  return (
    <NavContext.Provider value={nav}>
      <StudioFrame
        step={step}
        title={title}
        status={<SaveStatus />}
        hrefFor={(s) => (stepNumber(s) <= Math.max(draft.currentStep, n) ? nav.hrefFor(s) : null)}
        exit={exitLink}
        railExit={railExit}
        dark={step === 'preview'}
        preview={
          previewStage ? (
            <LivePreview stage={previewStage} fullHref={nav.hrefFor('preview')} />
          ) : undefined
        }
      >
        {children}
      </StudioFrame>
    </NavContext.Provider>
  );
}
