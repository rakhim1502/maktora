'use client';

import { useCallback } from 'react';
import type { MediaKind } from '@/features/media/rules';
import type { StudioMedia } from '@/features/letters/model';
import type { StudioErrorCode } from '@/features/letters/server/results';
import { useStudio } from '../studio-provider';
import type { PreparedFile } from './prepare-media';

export type UploadOutcome =
  { ok: true; media: StudioMedia } | { ok: false; code: StudioErrorCode | 'failed' };

/**
 * The three steps of an upload: ask the server for a one-time URL, PUT the
 * bytes there with progress, and ask the server to check what arrived. On
 * success the file joins the draft (a voice note or film replaces the old).
 */
export function useUploader() {
  const { draft, persistence, setMedia } = useStudio();
  const letterId = draft.id;

  return useCallback(
    async (
      kind: MediaKind,
      file: PreparedFile,
      onProgress: (fraction: number) => void,
    ): Promise<UploadOutcome> => {
      const request = await persistence.requestUpload(letterId, {
        kind,
        mimeType: file.mimeType,
        size: file.blob.size,
        fileName: file.fileName,
        width: file.width,
        height: file.height,
        durationSeconds: file.durationSeconds,
      });
      if (!request.ok) return { ok: false, code: request.code };

      const stored = await persistence.upload(
        request.uploadUrl,
        file.blob,
        request.contentType,
        onProgress,
      );
      if (!stored) {
        await persistence.deleteMedia(letterId, request.mediaId).catch(() => undefined);
        return { ok: false, code: 'failed' };
      }

      const done = await persistence.completeUpload(letterId, request.mediaId);
      if (!done.ok) return { ok: false, code: done.code };

      const media: StudioMedia = {
        id: request.mediaId,
        type: kind,
        status: 'ready',
        fileName: file.fileName,
        mimeType: request.contentType,
        size: file.blob.size,
        width: file.width,
        height: file.height,
        durationSeconds: file.durationSeconds,
        caption: null,
        transcript: null,
        sortOrder: 0,
        url: done.url,
      };
      setMedia((list) => {
        const kept = kind === 'photo' ? list : list.filter((m) => m.type !== kind);
        const sortOrder = kept.reduce((max, m) => Math.max(max, m.sortOrder + 1), 0);
        return [...kept, { ...media, sortOrder }];
      });
      return { ok: true, media };
    },
    [letterId, persistence, setMedia],
  );
}
