'use client';

import {
  addPageAction,
  removePageAction,
  saveDraftAction,
  saveSurpriseAction,
} from '@/features/letters/server/actions';
import { saveLockAction } from '@/features/letters/server/lock-actions';
import { publishLetterAction } from '@/features/letters/server/publish-actions';
import {
  completeUploadAction,
  deleteMediaAction,
  reorderMediaAction,
  requestUploadAction,
  updateMediaDetailsAction,
} from '@/features/media/server/media-actions';
import { uploadWithProgress, type StudioPersistence } from './persistence';

/** The studio's persistence in the app: Server Actions, checked on the server. */
export const serverPersistence: StudioPersistence = {
  save: saveDraftAction,
  addPage: addPageAction,
  removePage: removePageAction,
  saveSurprise: saveSurpriseAction,
  saveLock: saveLockAction,
  requestUpload: requestUploadAction,
  upload: uploadWithProgress,
  completeUpload: completeUploadAction,
  updateMedia: updateMediaDetailsAction,
  reorderMedia: reorderMediaAction,
  deleteMedia: deleteMediaAction,
  publish: publishLetterAction,
};
