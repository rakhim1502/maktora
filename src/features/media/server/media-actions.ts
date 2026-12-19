'use server';

import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/session';
import { isSupabaseConfigured } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getEntitlements } from '@/features/billing/server/entitlements';
import { failure, type StudioResult } from '@/features/letters/server/results';
import { MEDIA_BUCKET } from '@/features/letters/server/queries';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';
import {
  baseMime,
  cleanFileName,
  contentMatches,
  EXTENSION_BY_MIME,
  kindAccepts,
  MEDIA_RULES,
  type MediaKind,
} from '../rules';

/**
 * Uploads (S04). The browser never writes to storage on its own authority:
 *  1. requestUpload — the server checks ownership, the plan's limits, the
 *     type and the size, records a `pending` row and signs a one-time upload
 *     URL for exactly one path in the owner's folder;
 *  2. the browser PUTs the file to that URL (with progress);
 *  3. completeUpload — the server reads the stored object's real size and
 *     first bytes; only if they match does the row become `ready`.
 * A voice note or film replaces the previous one ("Qayta yozish").
 */

const requestSchema = z
  .object({
    kind: z.enum(['photo', 'audio', 'video']),
    mimeType: z.string().max(100),
    size: z.number().int().positive(),
    fileName: z.string().max(500),
    width: z.number().int().min(1).max(20_000).nullable(),
    height: z.number().int().min(1).max(20_000).nullable(),
    durationSeconds: z.number().min(0).max(3_600).nullable(),
  })
  .strict();

export type UploadRequest = z.input<typeof requestSchema>;

interface OwnedLetter {
  id: string;
  owner_id: string;
  status: string;
  first_opened_at: string | null;
}

async function ownedLetter(
  letterId: string,
): Promise<OwnedLetter | 'notFound' | 'frozen' | 'error'> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('letters')
    .select('id, owner_id, status, first_opened_at')
    .eq('id', letterId)
    .maybeSingle();
  if (error) return 'error';
  if (!data) return 'notFound';
  if (data.status === 'revoked' || data.first_opened_at) return 'frozen';
  return data;
}

function adminOrNull() {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

export async function requestUploadAction(
  letterId: string,
  input: UploadRequest,
): Promise<StudioResult<{ mediaId: string; uploadUrl: string; contentType: string }>> {
  if (!isSupabaseConfigured()) return failure('unavailable');
  const user = await getCurrentUser();
  if (!user) return failure('sessionExpired');
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const req = parsed.data;
  const mime = baseMime(req.mimeType);
  const kind: MediaKind = req.kind;

  if (!kindAccepts(kind, mime)) return failure('uploadRejected');
  if (req.size > MEDIA_RULES[kind].maxBytes) return failure('uploadRejected');

  const letter = await ownedLetter(letterId);
  if (letter === 'error') return failure('generic');
  if (letter === 'notFound' || letter === 'frozen') return failure(letter);
  if (!(await checkRateLimit(RATE_LIMITS.uploadPerUser, user.id))) return failure('rateLimited');

  const { limits } = await getEntitlements();
  if (!limits) return failure('limit');
  if (kind === 'video') {
    if (!limits.film) return failure('limit');
    if ((req.durationSeconds ?? 0) > MEDIA_RULES.video.maxSeconds + 1)
      return failure('uploadRejected');
  }
  if (kind === 'audio' && (req.durationSeconds ?? 0) > limits.voiceNoteSeconds + 1)
    return failure('limit');

  const admin = adminOrNull();
  if (!admin) return failure('unavailable');

  const supabase = await createSupabaseServerClient();
  const existing = await supabase
    .from('letter_media')
    .select('id, media_type, status, storage_path, sort_order')
    .eq('letter_id', letterId);
  if (existing.error) return failure('generic');

  if (kind === 'photo') {
    const photos = existing.data.filter(
      (m) => m.media_type === 'photo' && m.status !== 'failed',
    ).length;
    if (photos >= limits.photosPerLetter) return failure('limit');
  } else {
    // One voice note and one film per letter. Unfinished attempts are cleared
    // now; the ready one is replaced only once the new file has passed its
    // checks (completeUpload), so a failed re-recording never loses the old.
    for (const old of existing.data.filter((m) => m.media_type === kind && m.status !== 'ready')) {
      await admin.storage.from(MEDIA_BUCKET).remove([old.storage_path]);
      await admin.from('letter_media').delete().eq('id', old.id);
    }
  }

  const mediaId = crypto.randomUUID();
  const path = `${user.id}/${letterId}/${mediaId}.${EXTENSION_BY_MIME[mime]}`;
  const sortOrder = existing.data.reduce((max, m) => Math.max(max, m.sort_order + 1), 0);

  const inserted = await admin.from('letter_media').insert({
    id: mediaId,
    letter_id: letterId,
    owner_id: user.id,
    media_type: kind,
    storage_path: path,
    original_filename: cleanFileName(req.fileName),
    mime_type: mime,
    file_size: req.size,
    width: kind === 'photo' ? req.width : null,
    height: kind === 'photo' ? req.height : null,
    duration_seconds: kind === 'photo' ? null : req.durationSeconds,
    status: 'pending',
    sort_order: Math.min(sortOrder, 32_000),
  });
  if (inserted.error) return failure('generic');

  const signed = await admin.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (signed.error || !signed.data) {
    await admin.from('letter_media').delete().eq('id', mediaId);
    return failure('unavailable');
  }
  return { ok: true, mediaId, uploadUrl: signed.data.signedUrl, contentType: mime };
}

/** Reads the first bytes and total size of a stored object without downloading it whole. */
async function inspectObject(
  admin: ReturnType<typeof createAdminClient>,
  path: string,
): Promise<{ head: Uint8Array; size: number } | null> {
  const signed = await admin.storage.from(MEDIA_BUCKET).createSignedUrl(path, 60);
  if (signed.error || !signed.data) return null;
  const response = await fetch(signed.data.signedUrl, { headers: { Range: 'bytes=0-63' } });
  if (!response.ok) return null;
  const head = new Uint8Array(await response.arrayBuffer()).subarray(0, 64);
  const range = response.headers.get('content-range');
  const total = range
    ? Number(range.split('/')[1])
    : Number(response.headers.get('content-length'));
  return Number.isFinite(total) && total > 0 ? { head, size: total } : null;
}

export async function completeUploadAction(
  letterId: string,
  mediaId: string,
): Promise<StudioResult<{ url: string | null }>> {
  if (!isSupabaseConfigured()) return failure('unavailable');
  const user = await getCurrentUser();
  if (!user) return failure('sessionExpired');

  const supabase = await createSupabaseServerClient();
  const row = await supabase
    .from('letter_media')
    .select('id, media_type, mime_type, storage_path, status')
    .eq('id', mediaId)
    .eq('letter_id', letterId)
    .maybeSingle();
  if (row.error) return failure('generic');
  if (!row.data) return failure('notFound');
  if (row.data.status === 'ready') return { ok: true, url: null };

  const admin = adminOrNull();
  if (!admin) return failure('unavailable');

  const object = await inspectObject(admin, row.data.storage_path);
  const kind = row.data.media_type;
  const valid =
    object !== null &&
    object.size <= MEDIA_RULES[kind].maxBytes &&
    contentMatches(object.head, row.data.mime_type);

  if (!valid) {
    await admin.storage.from(MEDIA_BUCKET).remove([row.data.storage_path]);
    await admin.from('letter_media').update({ status: 'failed' }).eq('id', mediaId);
    return failure('uploadRejected');
  }

  const { error } = await admin
    .from('letter_media')
    .update({ status: 'ready', file_size: object.size })
    .eq('id', mediaId);
  if (error) return failure('generic');

  if (kind !== 'photo') {
    // "Qayta yozish": the new voice note or film replaces the previous one.
    const previous = await admin
      .from('letter_media')
      .select('id, storage_path')
      .eq('letter_id', letterId)
      .eq('media_type', kind)
      .neq('id', mediaId);
    for (const old of previous.data ?? []) {
      await admin.storage.from(MEDIA_BUCKET).remove([old.storage_path]);
      await admin.from('letter_media').delete().eq('id', old.id);
    }
  }

  const preview = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(row.data.storage_path, 60 * 60);
  return { ok: true, url: preview.data?.signedUrl ?? null };
}

const detailsSchema = z
  .object({
    caption: z
      .string()
      .max(560)
      .transform((v) => v.replace(/\s+/gu, ' ').trim().slice(0, 280) || null)
      .optional(),
    transcript: z
      .string()
      .max(10_000)
      .transform((v) => v.trim().slice(0, 5_000) || null)
      .optional(),
  })
  .strict();

/** Caption (S04 "Izoh qo‘shing") and voice transcript ("Matnini qo‘shish"). RLS: owner only. */
export async function updateMediaDetailsAction(
  mediaId: string,
  details: z.input<typeof detailsSchema>,
): Promise<StudioResult> {
  const user = await getCurrentUser();
  if (!user) return failure('sessionExpired');
  const parsed = detailsSchema.safeParse(details);
  if (!parsed.success) return failure('invalid');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('letter_media')
    .update(parsed.data)
    .eq('id', mediaId)
    .select('id')
    .maybeSingle();
  if (error) return failure(error.code === '42501' ? 'frozen' : 'generic');
  return data ? { ok: true } : failure('notFound');
}

/** New order of the photos ("tartibini sudrab o‘zgartiring"). */
export async function reorderMediaAction(
  letterId: string,
  orderedIds: string[],
): Promise<StudioResult> {
  const user = await getCurrentUser();
  if (!user) return failure('sessionExpired');
  const ids = z.array(z.uuid()).max(100).safeParse(orderedIds);
  if (!ids.success) return failure('invalid');
  const supabase = await createSupabaseServerClient();
  for (const [index, id] of ids.data.entries()) {
    const { error } = await supabase
      .from('letter_media')
      .update({ sort_order: index })
      .eq('id', id)
      .eq('letter_id', letterId);
    if (error) return failure(error.code === '42501' ? 'frozen' : 'generic');
  }
  return { ok: true };
}

export async function deleteMediaAction(letterId: string, mediaId: string): Promise<StudioResult> {
  const user = await getCurrentUser();
  if (!user) return failure('sessionExpired');
  const supabase = await createSupabaseServerClient();
  const row = await supabase
    .from('letter_media')
    .select('storage_path')
    .eq('id', mediaId)
    .eq('letter_id', letterId)
    .maybeSingle();
  if (row.error) return failure('generic');
  if (!row.data) return failure('notFound');

  const removed = await supabase.from('letter_media').delete().eq('id', mediaId);
  if (removed.error) return failure(removed.error.code === '42501' ? 'frozen' : 'generic');
  // Owners may delete objects in their own folder (storage policy).
  await supabase.storage.from(MEDIA_BUCKET).remove([row.data.storage_path]);
  return { ok: true };
}
