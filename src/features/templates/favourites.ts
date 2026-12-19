'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Favourite templates ("Sevimlilarga saqlash", A4).
 *
 * Until accounts exist (Phase 3) favourites live on this device only, in
 * localStorage. Phase 3 moves them to the user's profile and imports any
 * saved here on first sign-in. Storage can be unavailable (private browsing,
 * quota): reads then return nothing and writes report failure, so the button
 * never claims a save that did not happen.
 */

const STORAGE_KEY = 'maktora:favourite-templates';
const CHANGE_EVENT = 'maktora:favourites-change';

function readRaw(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function parseFavourites(raw: string): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Returns whether `slug` is a favourite and a toggle that reports success. */
export function useFavourite(slug: string) {
  // The snapshot is the raw string, so React compares a stable primitive.
  const raw = useSyncExternalStore(subscribe, readRaw, () => '');
  const isFavourite = parseFavourites(raw).includes(slug);

  const toggle = useCallback((): boolean => {
    const current = parseFavourites(readRaw());
    const next = current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug];
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      return false;
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
    return true;
  }, [slug]);

  return { isFavourite, toggle };
}
