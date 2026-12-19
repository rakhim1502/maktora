'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  STAGE_SECONDS_MAX,
  TIMED_STAGES,
  type RecipientLetter,
  type RecipientView,
  type TimedStage,
} from '@/features/recipient/model';
import {
  openLetterAction,
  recipientMediaAction,
  recordEventAction,
  sendReactionAction,
  unlockLetterAction,
} from '@/features/recipient/server/actions';
import { LockScreen } from './arrival-screen';
import { Ceremony } from './ceremony';
import type { Stage } from './ceremony-context';
import { GoneScreen, NotYetScreen } from './gate-screens';
import type { CeremonyServices } from './services';

/** The recipient's services, wired to the Server Actions. The token travels in the request body only. */
function useLiveServices(token: string, isOwner: boolean): CeremonyServices {
  const viewId = useRef<Promise<string | null> | null>(null);
  return useMemo<CeremonyServices>(
    () => ({
      mode: 'live',
      isOwner,
      open() {
        viewId.current ??= openLetterAction(token)
          .then((r) => (r.ok ? r.viewId : null))
          .catch(() => null);
      },
      event(type, value) {
        if (isOwner || !viewId.current) return;
        void viewId.current.then((id) => {
          if (id)
            return recordEventAction(token, { viewId: id, type, value: value ?? {} }).catch(
              () => undefined,
            );
        });
      },
      async react(input) {
        try {
          const r = await sendReactionAction(token, input);
          if (r.ok) return 'ok';
          if (r.code === 'owner') return 'owner';
          return r.code === 'rateLimited' ? 'rateLimited' : 'error';
        } catch {
          return 'error';
        }
      },
      async mediaUrls() {
        try {
          const r = await recipientMediaAction(token);
          return r.ok ? r.urls : null;
        } catch {
          return null;
        }
      },
    }),
    [token, isOwner],
  );
}

function LiveCeremony({
  token,
  letter,
  isOwner,
  startAt,
}: {
  token: string;
  letter: RecipientLetter;
  isOwner: boolean;
  startAt: 'arrival' | 'envelope';
}) {
  const services = useLiveServices(token, isOwner);
  const onStageChange = useStageTimer(services, startAt);
  return (
    <Ceremony letter={letter} services={services} startAt={startAt} onStageChange={onStageChange} />
  );
}

const isTimed = (stage: Stage): stage is TimedStage =>
  (TIMED_STAGES as readonly string[]).includes(stage);

/**
 * D6 "Qayerda ko‘proq to‘xtadi": how long each moment stayed on screen while
 * the page was visible. Sent when the moment ends or the page is hidden; the
 * services drop it unless the letter was opened and the sender keeps full
 * analytics (decided again on the server).
 */
function useStageTimer(services: CeremonyServices, startAt: Stage) {
  const current = useRef<{ stage: Stage; since: number | null }>({ stage: startAt, since: null });

  const flush = useCallback(() => {
    const { stage, since } = current.current;
    if (since === null) return;
    const seconds = Math.round((Date.now() - since) / 1000);
    current.current = { stage, since: null };
    if (isTimed(stage) && seconds >= 1) {
      services.event('stage_time', { stage, seconds: Math.min(seconds, STAGE_SECONDS_MAX) });
    }
  }, [services]);

  useEffect(() => {
    current.current.since = document.visibilityState === 'visible' ? Date.now() : null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
      else current.current.since = Date.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  return useCallback(
    (to: Stage) => {
      flush();
      current.current = {
        stage: to,
        since: document.visibilityState === 'visible' ? Date.now() : null,
      };
    },
    [flush],
  );
}

/**
 * /letter/[token], once the server has decided what this link may show.
 * After a correct answer the page asks the server again; the letter then
 * arrives and the ceremony continues from the envelope (the arrival was
 * the lock screen).
 */
export function LetterView({ token, view }: { token: string; view: RecipientView }) {
  const router = useRouter();
  const [unlockedHere, setUnlockedHere] = useState(false);

  switch (view.state) {
    case 'notFound':
    case 'revoked':
    case 'expired':
    case 'unavailable':
      return <GoneScreen state={view.state} />;
    case 'notYet':
      return <NotYetScreen cover={view.cover} opensAt={view.opensAt} timeZone={view.timeZone} />;
    case 'locked':
      return (
        <LockScreen
          cover={view.cover}
          lock={view.lock}
          submit={(attempt) => unlockLetterAction(token, attempt)}
          onUnlocked={() => {
            setUnlockedHere(true);
            router.refresh();
          }}
        />
      );
    case 'open':
      return (
        <LiveCeremony
          token={token}
          letter={view.letter}
          isOwner={view.isOwner}
          startAt={unlockedHere ? 'envelope' : 'arrival'}
        />
      );
  }
}
