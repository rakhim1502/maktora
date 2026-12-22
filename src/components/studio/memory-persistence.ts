'use client';

import type { LetterDoc } from '@/features/letters/document';
import type { LockSummary } from '@/features/letters/lock';
import type { StudioDraft } from '@/features/letters/model';
import type { DraftPatch, SurpriseInput } from '@/features/letters/schemas';
import type { StudioPersistence } from './persistence';

/**
 * Persistence without a server, for the design gallery's demo studio
 * (/dev/studio) and the unsaved S01. Clearly not the product: nothing leaves
 * the browser, files become local object URLs, and sealing produces no real
 * link. With `storageKey` the demo's "server" state is kept in this tab's
 * sessionStorage, so a reload behaves as it does against the real server
 * (versions, conflicts and the restore of unsaved words included).
 */

interface MemoryState {
  version: number;
  fields: Omit<DraftPatch, 'pages'>;
  pageOrder: string[];
  pages: Record<string, LetterDoc>;
  surprise?: SurpriseInput | null;
  lock?: LockSummary;
}

function readState(storageKey: string | undefined): MemoryState | null {
  if (!storageKey || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as MemoryState) : null;
  } catch {
    return null;
  }
}

/** The demo draft as its "server" last saved it, or `base` if nothing was saved. */
export function restoreMemoryDraft(base: StudioDraft, storageKey: string): StudioDraft {
  const state = readState(storageKey);
  if (!state) return base;
  const surprise = state.surprise === undefined ? base.surprise : state.surprise;
  return {
    ...base,
    ...(state.fields as Partial<StudioDraft>),
    version: state.version,
    pages: state.pageOrder.map((id) => ({
      id,
      content: state.pages[id] ?? { type: 'doc', content: [] },
    })),
    surprise: surprise
      ? {
          kind: surprise.kind,
          content: surprise.content,
          reveal: surprise.reveal,
          revealAt: surprise.revealAt,
          countdownTo: surprise.countdownTo,
          confirmFirst: surprise.confirmFirst,
        }
      : null,
    lock: state.lock ?? base.lock,
  };
}

export function memoryPersistence(
  options: { latencyMs?: number; storageKey?: string; initial?: StudioDraft } = {},
): StudioPersistence {
  const latency = options.latencyMs ?? 120;
  const wait = () => new Promise((resolve) => setTimeout(resolve, latency));
  const state: MemoryState = readState(options.storageKey) ?? {
    version: options.initial?.version ?? 1,
    fields: {},
    pageOrder: options.initial?.pages.map((p) => p.id) ?? [],
    pages: Object.fromEntries(options.initial?.pages.map((p) => [p.id, p.content]) ?? []),
  };
  const persist = () => {
    if (!options.storageKey) return;
    try {
      window.sessionStorage.setItem(options.storageKey, JSON.stringify(state));
    } catch {
      /* storage unavailable: the demo simply forgets on reload */
    }
  };
  const files = new Map<string, string>();

  return {
    async save(_letterId, version, patch) {
      await wait();
      if (version !== state.version) return { ok: false, code: 'conflict' };
      const { pages, ...fields } = patch;
      Object.assign(state.fields, fields);
      for (const page of pages ?? []) state.pages[page.id] = page.content as LetterDoc;
      state.version += 1;
      persist();
      return { ok: true, version: state.version };
    },
    async addPage() {
      await wait();
      const id = crypto.randomUUID();
      state.pageOrder.push(id);
      state.pages[id] = { type: 'doc', content: [] };
      persist();
      return { ok: true, id };
    },
    async removePage(_letterId, pageId) {
      await wait();
      state.pageOrder = state.pageOrder.filter((id) => id !== pageId);
      delete state.pages[pageId];
      persist();
      return { ok: true };
    },
    async saveSurprise(_letterId, input) {
      await wait();
      state.surprise = input;
      persist();
      return { ok: true };
    },
    async saveLock(_letterId, input) {
      await wait();
      const lock: LockSummary =
        input.type === 'none'
          ? { type: 'none', hasPassword: false, question: null, hint: null, answerCount: 0 }
          : input.type === 'password'
            ? { type: 'password', hasPassword: true, question: null, hint: null, answerCount: 0 }
            : {
                type: 'question',
                hasPassword: false,
                question: input.question,
                hint: input.hint || null,
                answerCount: input.answers?.length ?? state.lock?.answerCount ?? 0,
              };
      state.lock = lock;
      // As on the server, any change to the letter bumps its version.
      state.version += 1;
      persist();
      return { ok: true, lock, version: state.version };
    },
    async requestUpload(_letterId, request) {
      await wait();
      const mediaId = crypto.randomUUID();
      return {
        ok: true,
        mediaId,
        uploadUrl: `memory:${mediaId}`,
        contentType: request.mimeType.split(';')[0]!,
      };
    },
    async upload(url, file, _contentType, onProgress) {
      const id = url.replace(/^memory:/, '');
      for (let step = 1; step <= 5; step += 1) {
        await new Promise((resolve) => setTimeout(resolve, latency / 2));
        onProgress(step / 5);
      }
      files.set(id, URL.createObjectURL(file));
      return true;
    },
    async completeUpload(_letterId, mediaId) {
      await wait();
      const url = files.get(mediaId);
      return url ? { ok: true, url } : { ok: false, code: 'uploadRejected' };
    },
    async updateMedia() {
      await wait();
      return { ok: true };
    },
    async reorderMedia() {
      await wait();
      return { ok: true };
    },
    async deleteMedia(_letterId, mediaId) {
      const url = files.get(mediaId);
      if (url) URL.revokeObjectURL(url);
      files.delete(mediaId);
      return { ok: true };
    },
    async publish() {
      await wait();
      return { ok: true, delivery: 'link' };
    },
  };
}
