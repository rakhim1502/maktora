'use client';

import { MEDIA_RULES, PHOTO_MAX_EDGE, kindAccepts, type MediaKind } from '@/features/media/rules';

/**
 * Prepares a chosen file for upload, in the browser.
 *
 * Photos are always redrawn on a canvas and saved as JPEG: this removes the
 * camera's metadata (EXIF, including GPS location) before anything leaves the
 * device, applies the orientation, converts HEIC where the browser can read
 * it (Safari), and keeps the longest side to 2560px. Audio and video are
 * checked for type, size and length; their bytes are uploaded unchanged and
 * the server checks their signature.
 */

export type PrepareError =
  | { code: 'type' }
  | { code: 'heic' }
  | { code: 'unreadable' }
  | { code: 'tooBig'; sizeMb: number; maxMb: number }
  | { code: 'tooLong'; seconds: number; maxSeconds: number };

export interface PreparedFile {
  blob: Blob;
  mimeType: string;
  fileName: string;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

const MB = 1024 * 1024;
const isHeic = (file: File) => /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
const mb = (bytes: number) => Math.round((bytes / MB) * 10) / 10;

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Fall through to <img>, which some browsers decode more widely.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `compress`: the tile's "Siqib, qayta urinish" — smaller and lighter. */
export async function preparePhoto(
  file: File,
  { compress = false }: { compress?: boolean } = {},
): Promise<PreparedFile | PrepareError> {
  const max = MEDIA_RULES.photo.maxBytes;
  if (!compress && file.size > max)
    return { code: 'tooBig', sizeMb: mb(file.size), maxMb: mb(max) };
  if (!file.type.startsWith('image/') && !isHeic(file)) return { code: 'type' };

  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    return { code: isHeic(file) ? 'heic' : 'unreadable' };
  }
  const width0 = 'naturalWidth' in source ? source.naturalWidth : source.width;
  const height0 = 'naturalHeight' in source ? source.naturalHeight : source.height;
  if (!width0 || !height0) return { code: 'unreadable' };

  const edge = compress ? 1920 : PHOTO_MAX_EDGE;
  const scale = Math.min(1, edge / Math.max(width0, height0));
  const width = Math.max(1, Math.round(width0 * scale));
  const height = Math.max(1, Math.round(height0 * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { code: 'unreadable' };
  // Transparent PNGs sit on letter paper rather than black.
  ctx.fillStyle = '#FBF8F2';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  if ('close' in source) source.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', compress ? 0.78 : 0.88),
  );
  if (!blob) return { code: 'unreadable' };
  if (blob.size > max) return { code: 'tooBig', sizeMb: mb(blob.size), maxMb: mb(max) };

  const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
  return {
    blob,
    mimeType: 'image/jpeg',
    fileName: `${base}.jpg`,
    width,
    height,
    durationSeconds: null,
  };
}

/** Length of an audio or video file, or null when the browser cannot tell. */
export function mediaDuration(file: Blob, kind: 'audio' | 'video'): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(kind);
    const url = URL.createObjectURL(file);
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      // Recorded WebM reports Infinity until played through; treat as unknown.
      done(Number.isFinite(el.duration) ? el.duration : null);
    };
    el.onerror = () => done(null);
    el.src = url;
  });
}

export async function prepareTimed(
  file: File,
  kind: Extract<MediaKind, 'audio' | 'video'>,
  maxSeconds: number,
  knownSeconds?: number,
): Promise<PreparedFile | PrepareError> {
  const rules = MEDIA_RULES[kind];
  if (!kindAccepts(kind, file.type)) return { code: 'type' };
  if (file.size > rules.maxBytes)
    return { code: 'tooBig', sizeMb: mb(file.size), maxMb: mb(rules.maxBytes) };
  const seconds = knownSeconds ?? (await mediaDuration(file, kind));
  // A little grace for encoders that round up.
  if (seconds !== null && seconds > maxSeconds + 0.5) {
    return { code: 'tooLong', seconds: Math.round(seconds), maxSeconds };
  }
  return {
    blob: file,
    mimeType: file.type,
    fileName: file.name,
    width: null,
    height: null,
    durationSeconds: seconds === null ? null : Math.round(seconds * 10) / 10,
  };
}

export const isPrepareError = (value: PreparedFile | PrepareError): value is PrepareError =>
  'code' in value;

/** "1:42" */
export function formatLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
