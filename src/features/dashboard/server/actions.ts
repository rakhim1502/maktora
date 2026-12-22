'use server';

import { getLocale } from 'next-intl/server';
import { z } from 'zod';
import { isLocale } from '@/i18n/routing';
import { getCurrentUser } from '@/lib/auth/session';
import { getPublicEnv, getTokenEncryptionKey, isSupabaseConfigured } from '@/lib/env';
import {
  encryptToken,
  generateToken,
  hashTokenForQuery,
  parseEncryptionKey,
} from '@/lib/security/tokens';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { parseLetterDoc, type LetterBlock, type LetterDoc } from '@/features/letters/document';
import { MEDIA_BUCKET } from '@/features/letters/server/queries';
import { loadSealedLetter } from '@/features/letters/server/sealed';
import { letterUrl } from '@/features/letters/share';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';

/**
 * What the dashboard can do to a letter (D2–D6 actions menu). Ownership is
 * always proven as the user first (Row Level Security: someone else's letter
 * is "not found"); only then does code that needs server powers (links,
 * storage) run as the service role, still pinned to the owner's id.
 */

export type DashboardErrorCode =
  | 'sessionExpired'
  | 'notFound'
  | 'invalid'
  | 'rateLimited'
  | 'unavailable'
  | 'closedByMaktora'
  | 'generic';

export type DashboardResult<T extends object = object> =
  ({ ok: true } & T) | { ok: false; code: DashboardErrorCode };

const fail = (code: DashboardErrorCode) => ({ ok: false as const, code });
const idSchema = z.uuid();

async function owner() {
  if (!isSupabaseConfigured()) return null;
  return getCurrentUser();
}

function adminOrNull() {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

async function currentLocale(): Promise<'uz' | 'en'> {
  const locale = await getLocale();
  return isLocale(locale) ? locale : 'uz';
}

/** The owner's view of the letter's state (RLS), or null if it is not theirs. */
async function ownLetter(letterId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('letters')
    .select('id, owner_id, status, first_opened_at')
    .eq('id', letterId)
    .maybeSingle();
  if (error) throw new Error('Could not load the letter.');
  return data;
}

// ── Link ─────────────────────────────────────────────────────────────────────

/** "Havolani nusxalash" / QR: the recipient's link, decrypted on the server. */
export async function copyLinkAction(letterId: unknown): Promise<DashboardResult<{ url: string }>> {
  const id = idSchema.safeParse(letterId);
  if (!id.success) return fail('invalid');
  const user = await owner();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.linkPerUser, user.id))) return fail('rateLimited');

  const letter = await loadSealedLetter(id.data, await currentLocale());
  if (!letter) return fail('notFound');
  if (letter.status !== 'published') return fail('invalid');
  if (!letter.url) return fail('unavailable');
  return { ok: true, url: letter.url };
}

/**
 * "Havolani bekor qilish": the link stops working at once and its secrets are
 * erased. The letter stays in the owner's archive.
 */
export async function revokeLinkAction(letterId: unknown): Promise<DashboardResult> {
  const id = idSchema.safeParse(letterId);
  if (!id.success) return fail('invalid');
  const user = await owner();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.linkPerUser, user.id))) return fail('rateLimited');

  const letter = await ownLetter(id.data);
  if (!letter) return fail('notFound');
  if (letter.status === 'revoked') return { ok: true };
  if (letter.status !== 'published') return fail('invalid');

  const admin = adminOrNull();
  if (!admin) return fail('unavailable');
  const { error } = await admin
    .from('letters')
    .update({
      status: 'revoked',
      revoked_at: new Date().toISOString(),
      public_token_hash: null,
      token_ciphertext: null,
    })
    .eq('id', id.data)
    .eq('owner_id', user.id)
    .eq('status', 'published');
  return error ? fail('generic') : { ok: true };
}

/**
 * "Yangi havola yaratish": a fresh link replaces the old one, which stops
 * working at once. Also reopens a revoked letter under a new link, unless
 * Maktora closed it (the database refuses: letters_closed_by_admin_has_no_link).
 */
export async function regenerateLinkAction(
  letterId: unknown,
): Promise<DashboardResult<{ url: string }>> {
  const id = idSchema.safeParse(letterId);
  if (!id.success) return fail('invalid');
  const user = await owner();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.linkPerUser, user.id))) return fail('rateLimited');

  const letter = await ownLetter(id.data);
  if (!letter) return fail('notFound');
  if (letter.status === 'draft') return fail('invalid');

  let key: Buffer;
  try {
    key = parseEncryptionKey(getTokenEncryptionKey() ?? undefined);
  } catch {
    return fail('unavailable');
  }
  const admin = adminOrNull();
  if (!admin) return fail('unavailable');

  const token = generateToken();
  const { data, error } = await admin
    .from('letters')
    .update({
      status: 'published',
      revoked_at: null,
      public_token_hash: hashTokenForQuery(token),
      token_ciphertext: encryptToken(token, key, id.data),
    })
    .eq('id', id.data)
    .eq('owner_id', user.id)
    .in('status', ['published', 'revoked'])
    .select('id')
    .maybeSingle();
  if (error?.code === '23514') return fail('closedByMaktora');
  if (error || !data) return fail('generic');
  return {
    ok: true,
    url: letterUrl(getPublicEnv().NEXT_PUBLIC_APP_URL, token, await currentLocale()),
  };
}

// ── Lists ────────────────────────────────────────────────────────────────────

/** "Ro‘yxatdan olib qo‘yish" / "Ro‘yxatga qaytarish". The letter itself is untouched. */
export async function setArchivedAction(
  letterId: unknown,
  archived: unknown,
): Promise<DashboardResult> {
  const id = idSchema.safeParse(letterId);
  if (!id.success || typeof archived !== 'boolean') return fail('invalid');
  const user = await owner();
  if (!user) return fail('sessionExpired');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('letters')
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq('id', id.data)
    .select('id')
    .maybeSingle();
  if (error) return fail('generic');
  return data ? { ok: true } : fail('notFound');
}

/**
 * Deletes a letter for good: its pages, surprise, activity and files. A sealed
 * letter's link stops working (the recipient sees that it no longer exists).
 */
export async function deleteLetterAction(letterId: unknown): Promise<DashboardResult> {
  const id = idSchema.safeParse(letterId);
  if (!id.success) return fail('invalid');
  const user = await owner();
  if (!user) return fail('sessionExpired');

  const supabase = await createSupabaseServerClient();
  const media = await supabase.from('letter_media').select('storage_path').eq('letter_id', id.data);
  if (media.error) return fail('generic');

  const { data, error } = await supabase
    .from('letters')
    .delete()
    .eq('id', id.data)
    .select('id')
    .maybeSingle();
  if (error) return fail('generic');
  if (!data) return fail('notFound');

  // Files last: they are only reachable through the rows just deleted. Only
  // paths inside the owner's own folder are ever removed.
  const paths = media.data
    .map((m) => m.storage_path)
    .filter((p) => p.startsWith(`${user.id}/${id.data}/`));
  if (paths.length > 0) {
    const admin = adminOrNull();
    const removed = admin ? await admin.storage.from(MEDIA_BUCKET).remove(paths) : null;
    if (!removed || removed.error) console.error('[dashboard] letter files not removed');
  }
  return { ok: true };
}

/**
 * "Nusxa olish": a new draft with the same words, look, surprise and files,
 * for another recipient or another day. The link, lock, opening time and
 * everything the recipient did stay with the original.
 */
export async function duplicateLetterAction(
  letterId: unknown,
): Promise<DashboardResult<{ id: string }>> {
  const id = idSchema.safeParse(letterId);
  if (!id.success) return fail('invalid');
  const user = await owner();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.draftCreatePerUser, user.id))) return fail('rateLimited');

  const supabase = await createSupabaseServerClient();
  const source = await supabase
    .from('letters')
    .select(
      'id, occasion, occasion_custom, recipient_name, title, signature, sender_display_name, font_style, template_id, theme_overrides',
    )
    .eq('id', id.data)
    .maybeSingle();
  if (source.error) return fail('generic');
  if (!source.data) return fail('notFound');

  const [chapters, media, surprise] = await Promise.all([
    supabase
      .from('letter_chapters')
      .select('title, content, sort_order')
      .eq('letter_id', id.data)
      .order('sort_order'),
    supabase
      .from('letter_media')
      .select(
        'id, media_type, storage_path, original_filename, mime_type, file_size, width, height, duration_seconds, caption, transcript, sort_order',
      )
      .eq('letter_id', id.data)
      .eq('status', 'ready')
      .order('sort_order'),
    supabase
      .from('letter_surprises')
      .select('kind, content, reveal, reveal_at, countdown_to, confirm_first')
      .eq('letter_id', id.data)
      .maybeSingle(),
  ]);
  if (chapters.error || media.error || surprise.error) return fail('generic');

  const s = source.data;
  const created = await supabase
    .from('letters')
    .insert({
      owner_id: user.id,
      current_step: 3,
      occasion: s.occasion,
      occasion_custom: s.occasion_custom,
      recipient_name: s.recipient_name,
      title: s.title,
      signature: s.signature,
      sender_display_name: s.sender_display_name,
      font_style: s.font_style,
      template_id: s.template_id,
      theme_overrides: s.theme_overrides ?? {},
    })
    .select('id')
    .single();
  if (created.error) return fail('generic');
  const copyId = created.data.id;

  // Files: copied inside the owner's folder, rows written by the server.
  const idMap = new Map<string, string>();
  if (media.data.length > 0) {
    const admin = adminOrNull();
    if (!admin) {
      await supabase.from('letters').delete().eq('id', copyId);
      return fail('unavailable');
    }
    for (const m of media.data) {
      if (!m.storage_path.startsWith(`${user.id}/${id.data}/`)) continue;
      const newId = crypto.randomUUID();
      const extension = m.storage_path.split('.').pop() ?? 'bin';
      const path = `${user.id}/${copyId}/${newId}.${extension}`;
      const copied = await admin.storage.from(MEDIA_BUCKET).copy(m.storage_path, path);
      if (copied.error) continue;
      const row = await admin.from('letter_media').insert({
        id: newId,
        letter_id: copyId,
        owner_id: user.id,
        media_type: m.media_type,
        storage_path: path,
        original_filename: m.original_filename,
        mime_type: m.mime_type,
        file_size: m.file_size,
        width: m.width,
        height: m.height,
        duration_seconds: m.duration_seconds,
        caption: m.caption,
        transcript: m.transcript,
        status: 'ready',
        sort_order: m.sort_order,
      });
      if (row.error) {
        await admin.storage.from(MEDIA_BUCKET).remove([path]);
        continue;
      }
      idMap.set(m.id, newId);
    }
  }

  const pages = chapters.data.length
    ? chapters.data
    : [{ title: null, content: { type: 'doc', content: [] }, sort_order: 0 }];
  const inserted = await supabase.from('letter_chapters').insert(
    pages.map((c) => ({
      letter_id: copyId,
      title: c.title,
      content: remapPhotos(parseLetterDoc(c.content), idMap),
      sort_order: c.sort_order,
    })),
  );
  if (inserted.error) {
    await supabase.from('letters').delete().eq('id', copyId);
    return fail('generic');
  }

  if (surprise.data) {
    await supabase.from('letter_surprises').insert({ letter_id: copyId, ...surprise.data });
  }
  return { ok: true, id: copyId };
}

/** Photos placed in the text point at the copies; photos that could not be copied are left out. */
function remapPhotos(doc: LetterDoc, idMap: Map<string, string>): LetterDoc {
  return {
    type: 'doc',
    content: doc.content.flatMap((block): LetterBlock[] => {
      if (block.type !== 'photo') return [block];
      const next = idMap.get(block.attrs.mediaId);
      return next ? [{ type: 'photo' as const, attrs: { mediaId: next } }] : [];
    }),
  };
}
