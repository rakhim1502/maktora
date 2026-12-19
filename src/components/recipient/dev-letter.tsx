'use client';

import { useMemo, useState } from 'react';
import type { RecipientCover, RecipientLetter } from '@/features/recipient/model';
import { LockScreen, type UnlockOutcome } from './arrival-screen';
import { Ceremony } from './ceremony';
import { GoneScreen, NotYetScreen, type GoneState } from './gate-screens';
import type { CeremonyServices } from './services';

export type DevLetterState = GoneState | 'notYet' | 'question' | 'password' | 'open';

/** The answer the fixture's lock accepts. */
const ANSWER = 'metro';
const HINT_AFTER = 3;

/**
 * Every state of /letter/[token] without a database: a development fixture
 * for the browser tests, served only with ENABLE_DEV_ROUTES. The lock checks
 * its answer here, in the browser — only because this is a fixture; the real
 * page checks it on the server (unlockLetterAction).
 */
export function DevLetter({
  state,
  letter,
  opensAt,
}: {
  state: DevLetterState;
  letter: RecipientLetter;
  /** For "not yet": when the fixture letter opens. */
  opensAt: string;
}) {
  const [unlocked, setUnlocked] = useState(false);
  const [tries, setTries] = useState(0);
  const services = useMemo<CeremonyServices>(
    () => ({
      mode: 'live',
      isOwner: false,
      open: () => undefined,
      event: () => undefined,
      react: async ({ message }) => (message === 'fail' ? 'error' : 'ok'),
      mediaUrls: async () => ({}),
    }),
    [],
  );
  const cover: RecipientCover = letter;

  if (
    state === 'notFound' ||
    state === 'revoked' ||
    state === 'expired' ||
    state === 'unavailable'
  ) {
    return <GoneScreen state={state} />;
  }
  if (state === 'notYet') {
    return <NotYetScreen cover={cover} opensAt={opensAt} timeZone={letter.timeZone} />;
  }
  if ((state === 'question' || state === 'password') && !unlocked) {
    const submit = async (attempt: string): Promise<UnlockOutcome> => {
      if (attempt.trim().toLowerCase() === ANSWER) return { ok: true };
      const next = tries + 1;
      setTries(next);
      return {
        ok: false,
        code: 'wrong',
        attemptsLeft: Math.max(0, HINT_AFTER - next),
        hint: state === 'question' && next >= HINT_AFTER ? 'Yer ostida' : null,
      };
    };
    return (
      <LockScreen
        cover={cover}
        lock={
          state === 'question'
            ? {
                type: 'question',
                question: 'Ilk bor qayerda uchrashganmiz?',
                hint: null,
                attemptsLeft: HINT_AFTER,
              }
            : { type: 'password' }
        }
        submit={submit}
        onUnlocked={() => setUnlocked(true)}
      />
    );
  }
  return (
    <Ceremony letter={letter} services={services} startAt={unlocked ? 'envelope' : 'arrival'} />
  );
}
