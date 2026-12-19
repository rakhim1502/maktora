'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useCeremonyServices } from './services';

/**
 * Links to the letter's media, fetched once they are needed (not with the
 * page) and shared by every screen. Links are short-lived; a screen whose
 * file fails to load asks again once (`refresh`), which covers a link that
 * lapsed while the recipient lingered.
 */
interface MediaState {
  urls: Record<string, string> | null;
  status: 'idle' | 'loading' | 'ready' | 'failed';
  request(): void;
  refresh(): void;
}

const MediaContext = createContext<MediaState | null>(null);

export function MediaProvider({ children }: { children: ReactNode }) {
  const services = useCeremonyServices();
  const [urls, setUrls] = useState<Record<string, string> | null>(null);
  const [status, setStatus] = useState<MediaState['status']>('idle');
  const inflight = useRef<Promise<void> | null>(null);

  const load = useCallback(() => {
    if (inflight.current) return;
    setStatus('loading');
    inflight.current = services
      .mediaUrls()
      .then((next) => {
        if (next) {
          setUrls(next);
          setStatus('ready');
        } else {
          setStatus('failed');
        }
      })
      .catch(() => setStatus('failed'))
      .finally(() => {
        inflight.current = null;
      });
  }, [services]);

  const request = useCallback(() => {
    if (status === 'idle') load();
  }, [status, load]);

  const value = useMemo(
    () => ({ urls, status, request, refresh: load }),
    [urls, status, request, load],
  );
  return <MediaContext.Provider value={value}>{children}</MediaContext.Provider>;
}

export function useMedia(): MediaState {
  const value = useContext(MediaContext);
  if (!value) throw new Error('useMedia must be used inside MediaProvider');
  return value;
}
