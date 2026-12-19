'use client';

import { useSyncExternalStore } from 'react';

const MINUTE = 60_000;

function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, MINUTE / 2);
  return () => window.clearInterval(id);
}

const minuteNow = () => Math.floor(Date.now() / MINUTE) * MINUTE;

/**
 * The current time, to the minute, for countdowns. Null during server
 * rendering and hydration, so the server and browser never disagree.
 */
export function useNow(): Date | null {
  const ms = useSyncExternalStore(subscribe, minuteNow, () => null);
  return ms === null ? null : new Date(ms);
}
