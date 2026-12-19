/**
 * What a letter may carry (S04) — shared by the studio (to refuse early, with
 * a clear reason) and the server (which decides). The storage bucket enforces
 * the same MIME list and an overall size cap on its own.
 */
export type MediaKind = 'photo' | 'audio' | 'video';

export const MB = 1024 * 1024;

export const MEDIA_RULES = {
  photo: {
    // HEIC is converted to JPEG in the browser before upload; see prepare-photo.ts.
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    /** The design's limit for a chosen file ("har biri 25 MB gacha"). */
    maxBytes: 25 * MB,
  },
  audio: {
    mimeTypes: ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/webm', 'audio/ogg'],
    maxBytes: 20 * MB,
  },
  video: {
    mimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    maxBytes: 100 * MB,
    /** "60 soniyagacha". */
    maxSeconds: 60,
  },
} as const satisfies Record<
  MediaKind,
  { mimeTypes: readonly string[]; maxBytes: number; maxSeconds?: number }
>;

/** Longest side of a photo after the studio prepares it. */
export const PHOTO_MAX_EDGE = 2560;

export const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/webm': 'weba',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

/** "audio/webm;codecs=opus" → "audio/webm". */
export function baseMime(mime: string): string {
  return mime.split(';')[0]!.trim().toLowerCase();
}

export function kindAccepts(kind: MediaKind, mime: string): boolean {
  return (MEDIA_RULES[kind].mimeTypes as readonly string[]).includes(baseMime(mime));
}

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((byte, i) => bytes[offset + i] === byte);

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/**
 * The real type of a file from its first bytes (at least 32), or null if it
 * is none of the accepted formats. The server trusts this, not the name or the
 * browser's claim. Container formats are mapped to the family the upload was
 * declared as (an .m4a and an .mp4 share the same signature).
 */
export function sniffMediaType(bytes: Uint8Array): {
  family: 'jpeg' | 'png' | 'webp' | 'mp3' | 'mp4' | 'aac' | 'webm' | 'ogg' | 'quicktime';
} | null {
  if (bytes.length < 12) return null;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { family: 'jpeg' };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { family: 'png' };
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return { family: 'webp' };
  if (
    ascii(bytes, 0, 3) === 'ID3' ||
    (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0)
  ) {
    return { family: 'mp3' };
  }
  if (bytes[0] === 0xff && (bytes[1]! & 0xf6) === 0xf0) return { family: 'aac' };
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return { family: 'webm' };
  if (ascii(bytes, 0, 4) === 'OggS') return { family: 'ogg' };
  if (ascii(bytes, 4, 8) === 'ftyp') {
    return ascii(bytes, 8, 10) === 'qt' ? { family: 'quicktime' } : { family: 'mp4' };
  }
  return null;
}

/** Which declared MIME types each sniffed family may stand for. */
const FAMILY_MIMES: Record<string, readonly string[]> = {
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  webp: ['image/webp'],
  mp3: ['audio/mpeg'],
  aac: ['audio/aac'],
  webm: ['audio/webm', 'video/webm'],
  ogg: ['audio/ogg'],
  mp4: ['audio/mp4', 'video/mp4', 'video/quicktime'],
  quicktime: ['video/quicktime', 'video/mp4'],
};

/** Does the file's content match the type it was uploaded as? */
export function contentMatches(bytes: Uint8Array, declaredMime: string): boolean {
  const sniffed = sniffMediaType(bytes);
  return sniffed !== null && (FAMILY_MIMES[sniffed.family] ?? []).includes(baseMime(declaredMime));
}

/**
 * A file name safe to keep for the sender's own reference: no path, no
 * control or markup characters, at most 120 characters. Never used to build a
 * storage path.
 */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/u).pop() ?? '';
  const cleaned = base
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  return cleaned.slice(0, 120) || 'file';
}
