'use client';

import {
  AnimatePresence,
  MotionConfig,
  motion,
  useIsPresent,
  useReducedMotion,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { RecipientLetter } from '@/features/recipient/model';
import { cn } from '@/lib/utils/cn';
import { ArrivalScreen } from './arrival-screen';
import { CeremonyProvider, stagesFor, type CeremonyState, type Stage } from './ceremony-context';
import { EnvelopeScreen, OpeningScreen, SealScreen, UnfoldScreen } from './envelope-screens';
import { MediaProvider } from './media';
import { GalleryScreen, VoiceScreen } from './media-screens';
import { MessageScreen } from './message-screen';
import { CeremonyServicesProvider, type CeremonyServices } from './services';
import { SignatureScreen } from './signature-screen';
import { SurpriseScreen } from './surprise-screen';
import { useCeremonySound } from './use-ceremony-sound';

// ── "Aa": the reader's text size, kept on this device ───────────────────────

const LARGE_TEXT_KEY = 'maktora:large-text';
const largeTextListeners = new Set<() => void>();

function readLargeText(): boolean {
  try {
    return localStorage.getItem(LARGE_TEXT_KEY) === 'on';
  } catch {
    return false;
  }
}

function writeLargeText(on: boolean) {
  try {
    localStorage.setItem(LARGE_TEXT_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
  largeTextListeners.forEach((listener) => listener());
}

function subscribeLargeText(listener: () => void) {
  largeTextListeners.add(listener);
  return () => largeTextListeners.delete(listener);
}

// ── The ceremony ─────────────────────────────────────────────────────────────

const SCREENS: Record<Stage, () => ReactNode> = {
  arrival: ArrivalScreen,
  envelope: EnvelopeScreen,
  seal: SealScreen,
  opening: OpeningScreen,
  unfold: UnfoldScreen,
  message: MessageScreen,
  gallery: GalleryScreen,
  voice: VoiceScreen,
  surprise: SurpriseScreen,
  signature: SignatureScreen,
};

/**
 * One screen of the ceremony. While a screen fades out it is still drawn, but
 * made inert: it cannot be focused, clicked or read by a screen reader.
 */
function StageFrame({
  stage,
  reducedMotion,
  children,
}: {
  stage: Stage;
  reducedMotion: boolean;
  children: ReactNode;
}) {
  const present = useIsPresent();
  return (
    <motion.div
      data-stage={present ? stage : undefined}
      tabIndex={-1}
      inert={!present}
      aria-hidden={present ? undefined : true}
      className="absolute inset-0 outline-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.45, ease: [0.2, 0.7, 0.2, 1] }}
    >
      {children}
    </motion.div>
  );
}

export interface CeremonyProps {
  letter: RecipientLetter;
  services: CeremonyServices;
  /** Where the ceremony begins: after unlocking, the arrival has been seen. */
  startAt?: Stage;
  /** Controlled stage, for the studio's preview (S08). */
  stage?: Stage;
  onStageChange?(stage: Stage): void;
  /** Forces reduced motion on (the studio's toggle); otherwise the device's setting. */
  reducedMotion?: boolean;
  className?: string;
}

/**
 * The recipient's ceremony, C1–C10: one screen at a time, in the order this
 * letter has, cross-fading between them. Every screen offers a way past its
 * animation, and with reduced motion the moves become simple cuts.
 */
export function Ceremony({
  letter,
  services,
  startAt = 'arrival',
  stage: controlled,
  onStageChange,
  reducedMotion: forceReduced,
  className,
}: CeremonyProps) {
  const stages = useMemo(() => stagesFor(letter), [letter]);
  const [own, setOwn] = useState<Stage>(startAt);
  const requested = controlled ?? own;
  const stage = stages.includes(requested) ? requested : stages[stages.length - 1]!;
  const [visited, setVisited] = useState<ReadonlySet<Stage>>(() => new Set());
  const deviceReduced = useReducedMotion() ?? false;
  const reducedMotion = forceReduced || deviceReduced;
  const sound = useCeremonySound();
  const largeText = useSyncExternalStore(subscribeLargeText, readLargeText, () => false);
  const opened = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const go = useCallback(
    (to: Stage) => {
      moved.current = true;
      setVisited((v) => (v.has(stage) ? v : new Set(v).add(stage)));
      if (controlled === undefined) setOwn(to);
      onStageChange?.(to);
    },
    [controlled, onStageChange, stage],
  );

  const markOpened = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    services.open();
  }, [services]);

  // A screen reached by moving through the ceremony takes the focus, so a
  // screen reader starts reading it; the first screen keeps the page's own.
  useEffect(() => {
    if (!moved.current) return;
    root.current
      ?.querySelector<HTMLElement>(`[data-stage="${stage}"]`)
      ?.focus({ preventScroll: true });
  }, [stage]);

  const state: CeremonyState = {
    letter,
    stages,
    stage,
    firstVisit: !visited.has(stage),
    go,
    next: () => {
      const to = stages[stages.indexOf(stage) + 1];
      if (to) go(to);
    },
    back: () => {
      const to = stages[stages.indexOf(stage) - 1];
      if (to) go(to);
    },
    markOpened,
    sound,
    reducedMotion,
    largeText,
    setLargeText: writeLargeText,
  };

  const Current = SCREENS[stage];

  return (
    <CeremonyServicesProvider value={services}>
      <MediaProvider>
        <CeremonyProvider value={state}>
          <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
            <div
              ref={root}
              className={cn(
                'relative h-full w-full overflow-hidden bg-ink',
                reducedMotion && 'reduce-motion',
                className,
              )}
            >
              <AnimatePresence initial={false}>
                <StageFrame key={stage} stage={stage} reducedMotion={reducedMotion}>
                  <Current />
                </StageFrame>
              </AnimatePresence>
            </div>
          </MotionConfig>
        </CeremonyProvider>
      </MediaProvider>
    </CeremonyServicesProvider>
  );
}
