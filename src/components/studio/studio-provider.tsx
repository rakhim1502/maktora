'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { PlanLimits } from '@/config/plans';
import type { LetterDoc } from '@/features/letters/document';
import type { LockSummary } from '@/features/letters/lock';
import type {
  StudioAuthor,
  StudioDraft,
  StudioMedia,
  StudioPage,
  StudioSurprise,
} from '@/features/letters/model';
import type { DraftPatch, SurpriseInput } from '@/features/letters/schemas';
import type { StudioFailure } from '@/features/letters/server/results';
import type { StudioPersistence } from './persistence';

/**
 * The studio's state and autosave.
 *
 * Every edit shows at once and is queued; after a short pause the queue is
 * saved as one patch with the version the studio last saw. Saves run one at a
 * time; edits made meanwhile wait for the next one. Until the server confirms,
 * the queue is also kept in this browser (localStorage), so a refresh, a
 * crash or an expired session never loses words: on the next visit they are
 * restored and saved, provided the letter has not changed elsewhere since.
 */

/** Draft fields edited through `edit()`; their names match DraftPatch. */
export type FieldEdit = Partial<
  Pick<
    StudioDraft,
    | 'currentStep'
    | 'occasion'
    | 'occasionCustom'
    | 'recipientName'
    | 'senderName'
    | 'signature'
    | 'deliveryChannel'
    | 'recipientEmail'
    | 'fontStyle'
    | 'templateSlug'
    | 'theme'
    | 'schedule'
    | 'expiryPolicy'
    | 'notifyOnOpen'
  >
>;

export type SaveState =
  | 'clean'
  | 'pending'
  | 'saving'
  | 'saved'
  | 'retrying'
  | 'failed'
  | 'conflict'
  | 'frozen'
  | 'session';

interface Queue {
  fields: FieldEdit;
  pages: Map<string, LetterDoc>;
  /** undefined: unchanged; null: removed. */
  surprise: StudioSurprise | null | undefined;
}

interface Backup {
  baseVersion: number;
  fields: FieldEdit;
  pages: Record<string, LetterDoc>;
  surprise?: StudioSurprise | null;
}

interface StudioContextValue {
  draft: StudioDraft;
  author: StudioAuthor;
  limits: PlanLimits | null;
  canPublish: boolean;
  persistence: StudioPersistence;
  saveState: SaveState;
  restored: boolean;
  /** Opened, revoked or refused by the server: nothing can change any more. */
  readOnly: boolean;
  edit: (fields: FieldEdit) => void;
  editPage: (pageId: string, content: LetterDoc) => void;
  setSurprise: (surprise: StudioSurprise | null) => void;
  addPage: () => Promise<StudioPage | StudioFailure>;
  removePage: (pageId: string) => Promise<boolean>;
  setMedia: (update: (media: StudioMedia[]) => StudioMedia[]) => void;
  /** Records a saved lock and the letter version the save produced. */
  setLock: (lock: LockSummary, version: number) => void;
  /** Saves everything queued now; resolves true when nothing is left unsaved. */
  flush: () => Promise<boolean>;
  retry: () => void;
  /** Replaces local state after the server changed the letter (sealing). */
  replace: (draft: StudioDraft) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const value = useContext(StudioContext);
  if (!value) throw new Error('useStudio must be used inside <StudioProvider>.');
  return value;
}

const DEBOUNCE_MS = 800;
const RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 15_000, 30_000];

export function toSurpriseInput(s: StudioSurprise): SurpriseInput {
  return {
    kind: s.kind,
    content: s.content,
    reveal: s.reveal,
    revealAt: s.reveal === 'at_time' ? s.revealAt : null,
    countdownTo: s.kind === 'countdown' ? s.countdownTo : null,
    confirmFirst: s.confirmFirst,
  };
}

const emptyQueue = (): Queue => ({ fields: {}, pages: new Map(), surprise: undefined });

export interface StudioProviderProps {
  initial: StudioDraft;
  author: StudioAuthor;
  limits: PlanLimits | null;
  canPublish: boolean;
  persistence: StudioPersistence;
  children: ReactNode;
}

export function StudioProvider({
  initial,
  author,
  limits,
  canPublish,
  persistence,
  children,
}: StudioProviderProps) {
  const [draft, setDraft] = useState(initial);
  const [saveState, setSaveState] = useState<SaveState>('clean');
  const [restored, setRestored] = useState(false);

  const letterId = initial.id;
  const backupKey = `maktora:studio:${letterId}`;
  const version = useRef(initial.version);
  const queue = useRef<Queue>(emptyQueue());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const attempts = useRef(0);
  const stopped = useRef(false);

  const hasQueued = () => {
    const q = queue.current;
    return Object.keys(q.fields).length > 0 || q.pages.size > 0 || q.surprise !== undefined;
  };

  const writeBackup = useCallback(() => {
    const q = queue.current;
    const backup: Backup = {
      baseVersion: version.current,
      fields: q.fields,
      pages: Object.fromEntries(q.pages),
      ...(q.surprise !== undefined ? { surprise: q.surprise } : {}),
    };
    try {
      window.localStorage.setItem(backupKey, JSON.stringify(backup));
    } catch {
      // Storage full or disabled: the server save still runs.
    }
  }, [backupKey]);

  const clearBackup = useCallback(() => {
    try {
      window.localStorage.removeItem(backupKey);
    } catch {
      /* ignore */
    }
  }, [backupKey]);

  /** Puts an unsaved batch back, under any newer edits. */
  const requeue = (batch: Queue) => {
    const q = queue.current;
    q.fields = { ...batch.fields, ...q.fields };
    for (const [id, content] of batch.pages) if (!q.pages.has(id)) q.pages.set(id, content);
    if (q.surprise === undefined) q.surprise = batch.surprise;
  };

  const runSaveRef = useRef<() => Promise<boolean>>(async () => true);

  const schedule = useCallback((delay = DEBOUNCE_MS) => {
    if (stopped.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void runSaveRef.current(), delay);
  }, []);

  const handleFailure = (failure: StudioFailure, batch: Queue): void => {
    switch (failure.code) {
      case 'conflict':
        requeue(batch);
        writeBackup();
        stopped.current = true;
        setSaveState('conflict');
        return;
      case 'frozen':
      case 'notFound':
        stopped.current = true;
        clearBackup();
        setSaveState('frozen');
        return;
      case 'sessionExpired':
        requeue(batch);
        writeBackup();
        stopped.current = true;
        setSaveState('session');
        return;
      case 'invalid':
        // A value the server refuses would fail forever; drop it, keep the rest.
        setSaveState('failed');
        return;
      default:
        requeue(batch);
        writeBackup();
        retryLater();
    }
  };

  const retryLater = () => {
    const delay = RETRY_DELAYS_MS[attempts.current];
    attempts.current += 1;
    if (delay === undefined) {
      setSaveState('failed');
      return;
    }
    setSaveState('retrying');
    schedule(delay);
  };

  const runSave = async (): Promise<boolean> => {
    if (stopped.current) return false;
    if (inFlight.current) await inFlight.current;
    if (!hasQueued()) return true;
    if (timer.current) clearTimeout(timer.current);

    const batch = queue.current;
    queue.current = emptyQueue();

    const work = (async () => {
      setSaveState('saving');
      try {
        if (Object.keys(batch.fields).length > 0 || batch.pages.size > 0) {
          const patch: DraftPatch = { ...batch.fields };
          if (batch.pages.size > 0) {
            patch.pages = [...batch.pages].map(([id, content]) => ({ id, content }));
          }
          const result = await persistence.save(letterId, version.current, patch);
          if (!result.ok) {
            handleFailure(result, batch);
            return false;
          }
          version.current = result.version;
        }
        if (batch.surprise !== undefined) {
          const result = await persistence.saveSurprise(
            letterId,
            batch.surprise === null ? null : toSurpriseInput(batch.surprise),
          );
          if (!result.ok) {
            handleFailure(result, { fields: {}, pages: new Map(), surprise: batch.surprise });
            return false;
          }
        }
        attempts.current = 0;
        if (hasQueued()) {
          writeBackup();
        } else {
          clearBackup();
          setSaveState('saved');
        }
        return true;
      } catch {
        // Network failure or a server that did not answer.
        requeue(batch);
        writeBackup();
        retryLater();
        return false;
      }
    })();

    inFlight.current = work;
    const ok = await work;
    inFlight.current = null;
    if (ok && hasQueued()) return runSaveRef.current();
    return ok && !hasQueued();
  };

  // The latest save routine, for timers and handlers created on earlier renders.
  useEffect(() => {
    runSaveRef.current = runSave;
  });

  const enqueue = useCallback(
    (apply: (q: Queue) => void) => {
      apply(queue.current);
      writeBackup();
      if (!stopped.current) setSaveState('pending');
      schedule();
    },
    [schedule, writeBackup],
  );

  const edit = useCallback(
    (fields: FieldEdit) => {
      setDraft((d) => ({ ...d, ...fields }));
      enqueue((q) => Object.assign(q.fields, fields));
    },
    [enqueue],
  );

  const editPage = useCallback(
    (pageId: string, content: LetterDoc) => {
      setDraft((d) => ({
        ...d,
        pages: d.pages.map((p) => (p.id === pageId ? { ...p, content } : p)),
      }));
      enqueue((q) => q.pages.set(pageId, content));
    },
    [enqueue],
  );

  const setSurprise = useCallback(
    (surprise: StudioSurprise | null) => {
      setDraft((d) => ({ ...d, surprise }));
      enqueue((q) => {
        q.surprise = surprise;
      });
    },
    [enqueue],
  );

  const addPage = useCallback(async (): Promise<StudioPage | StudioFailure> => {
    const result = await persistence.addPage(letterId);
    if (!result.ok) return result;
    const page: StudioPage = { id: result.id, content: { type: 'doc', content: [] } };
    setDraft((d) => ({ ...d, pages: [...d.pages, page] }));
    return page;
  }, [letterId, persistence]);

  const removePage = useCallback(
    async (pageId: string) => {
      queue.current.pages.delete(pageId);
      const result = await persistence.removePage(letterId, pageId);
      if (!result.ok) return false;
      setDraft((d) => ({ ...d, pages: d.pages.filter((p) => p.id !== pageId) }));
      return true;
    },
    [letterId, persistence],
  );

  const setMedia = useCallback((update: (media: StudioMedia[]) => StudioMedia[]) => {
    setDraft((d) => ({ ...d, media: update(d.media) }));
  }, []);

  const setLock = useCallback((lock: LockSummary, savedVersion: number) => {
    version.current = Math.max(version.current, savedVersion);
    setDraft((d) => ({ ...d, lock }));
  }, []);

  const flush = useCallback(() => runSaveRef.current(), []);

  const retry = useCallback(() => {
    attempts.current = 0;
    if (saveState === 'failed' || saveState === 'retrying') schedule(0);
  }, [saveState, schedule]);

  const replace = useCallback((next: StudioDraft) => {
    version.current = next.version;
    setDraft(next);
  }, []);

  // Restore edits a previous visit could not save.
  useEffect(() => {
    let backup: Backup | null = null;
    try {
      const raw = window.localStorage.getItem(backupKey);
      backup = raw ? (JSON.parse(raw) as Backup) : null;
    } catch {
      backup = null;
    }
    if (!backup) return;
    if (
      backup.baseVersion !== initial.version ||
      initial.firstOpenedAt ||
      initial.status === 'revoked'
    ) {
      // The letter changed elsewhere since: these edits cannot be applied safely.
      clearBackup();
      return;
    }
    const pages = new Map(Object.entries(backup.pages ?? {}));
    const restoredSurprise = backup.surprise;
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore from storage after mount */
    setDraft((d) => ({
      ...d,
      ...backup.fields,
      pages: d.pages.map((p) => (pages.has(p.id) ? { ...p, content: pages.get(p.id)! } : p)),
      ...(restoredSurprise !== undefined ? { surprise: restoredSurprise } : {}),
    }));
    setRestored(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    queue.current = {
      fields: backup.fields ?? {},
      pages,
      surprise: restoredSurprise,
    };
    schedule(0);
    // Runs once for this letter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backupKey]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasQueued() || inFlight.current) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Save as soon as the tab is hidden (phone switched apps, laptop closed).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && hasQueued()) void runSaveRef.current();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // A sealed letter stays editable until it is opened (S09 "alreadySealed").
  const readOnly =
    draft.status === 'revoked' || Boolean(draft.firstOpenedAt) || saveState === 'frozen';

  const value = useMemo<StudioContextValue>(
    () => ({
      draft,
      author,
      limits,
      canPublish,
      persistence,
      saveState,
      restored,
      readOnly,
      edit,
      editPage,
      setSurprise,
      addPage,
      removePage,
      setMedia,
      setLock,
      flush,
      retry,
      replace,
    }),
    [
      draft,
      author,
      limits,
      canPublish,
      persistence,
      saveState,
      restored,
      readOnly,
      edit,
      editPage,
      setSurprise,
      addPage,
      removePage,
      setMedia,
      setLock,
      flush,
      retry,
      replace,
    ],
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}
