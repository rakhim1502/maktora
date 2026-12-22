import type { LockInput, LockSummary } from '@/features/letters/lock';
import type { DraftPatch, SurpriseInput } from '@/features/letters/schemas';
import type { StudioResult } from '@/features/letters/server/results';
import type { DeliveryOutcome } from '@/features/letters/server/delivery';
import type { UploadRequest } from '@/features/media/server/media-actions';

/**
 * Everything the studio asks of the outside world. In the app these are the
 * Server Actions (server-persistence.ts); the design gallery's demo studio
 * uses an in-memory version so every screen can be seen and tested without a
 * Supabase project. The studio's components never know which one they use.
 */
export interface StudioPersistence {
  save(
    letterId: string,
    version: number,
    patch: DraftPatch,
  ): Promise<StudioResult<{ version: number }>>;
  addPage(letterId: string): Promise<StudioResult<{ id: string }>>;
  removePage(letterId: string, pageId: string): Promise<StudioResult>;
  saveSurprise(letterId: string, input: SurpriseInput | null): Promise<StudioResult>;
  /** Saving a lock changes the letter, so it answers with the letter's new version. */
  saveLock(
    letterId: string,
    input: LockInput,
  ): Promise<StudioResult<{ lock: LockSummary; version: number }>>;
  requestUpload(
    letterId: string,
    request: UploadRequest,
  ): Promise<StudioResult<{ mediaId: string; uploadUrl: string; contentType: string }>>;
  /** PUTs the file to the signed URL; resolves true when storage accepted it. */
  upload(
    url: string,
    file: Blob,
    contentType: string,
    onProgress: (fraction: number) => void,
  ): Promise<boolean>;
  completeUpload(letterId: string, mediaId: string): Promise<StudioResult<{ url: string | null }>>;
  updateMedia(
    mediaId: string,
    details: { caption?: string; transcript?: string },
  ): Promise<StudioResult>;
  reorderMedia(letterId: string, orderedIds: string[]): Promise<StudioResult>;
  deleteMedia(letterId: string, mediaId: string): Promise<StudioResult>;
  publish(
    letterId: string,
    options: { notifyOnOpen: boolean },
  ): Promise<StudioResult<{ delivery: DeliveryOutcome }>>;
}

/** Uploads with progress (fetch cannot report upload progress). */
export function uploadWithProgress(
  url: string,
  file: Blob,
  contentType: string,
  onProgress: (fraction: number) => void,
): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.onabort = () => resolve(false);
    xhr.send(file);
  });
}
