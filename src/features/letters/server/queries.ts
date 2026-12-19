import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { safeTimeZone } from '@/lib/utils/time';
import type { Database } from '@/types/database';
import { parseLetterDoc } from '../document';
import type { LockSummary } from '../lock';
import type { StudioDraft, StudioMedia, StudioSurprise } from '../model';
import { isLetterOccasion } from '../occasions';
import { utcToZoned, type ExpiryPolicy } from '../schedule';
import { DEFAULT_TEMPLATE_SLUG, parseThemeOverrides } from '../theme';

export const MEDIA_BUCKET = 'letter-media';
/** Owner previews in the studio: long enough for a working session. */
const PREVIEW_URL_SECONDS = 60 * 60;
/** An upload not finished within this time is treated as failed (tab closed mid-upload). */
export const STALE_UPLOAD_MS = 30 * 60 * 1000;

/** Columns the owner may read (never the token hash, ciphertext or password hash). */
export const LETTER_COLUMNS =
  'id, owner_id, status, current_step, occasion, occasion_custom, recipient_name, recipient_email, ' +
  'delivery_channel, signature, sender_display_name, font_style, template_id, theme_overrides, ' +
  'lock_type, lock_question, lock_hint, scheduled_at, reveal_timezone, expiry_policy, expires_at, ' +
  'first_opened_at, notify_on_open, published_at, revoked_at, archived_at, version, delivered_at, ' +
  'created_at, updated_at, templates(slug)';

type Client = SupabaseClient<Database>;

/**
 * The signed-in owner's letter as the studio sees it, or null if it does not
 * exist or is not theirs (RLS makes the two indistinguishable, by design).
 */
export async function loadStudioDraft(
  letterId: string,
  options: { now?: Date } = {},
): Promise<StudioDraft | null> {
  const supabase = await createSupabaseServerClient();
  const now = options.now ?? new Date();

  const { data: letter, error } = await supabase
    .from('letters')
    .select(LETTER_COLUMNS)
    .eq('id', letterId)
    .maybeSingle<LetterSelect>();
  if (error) throw new Error('Could not load the letter.');
  if (!letter) return null;

  const [chapters, media, surprise, answerCount] = await Promise.all([
    supabase
      .from('letter_chapters')
      .select('id, content, sort_order')
      .eq('letter_id', letterId)
      .order('sort_order'),
    supabase
      .from('letter_media')
      .select(
        'id, media_type, status, original_filename, mime_type, file_size, width, height, duration_seconds, caption, transcript, sort_order, storage_path, created_at',
      )
      .eq('letter_id', letterId)
      .order('sort_order'),
    supabase.from('letter_surprises').select('*').eq('letter_id', letterId).maybeSingle(),
    letter.lock_type === 'question' ? countLockAnswers(letterId) : Promise.resolve(0),
  ]);
  if (chapters.error || media.error || surprise.error)
    throw new Error('Could not load the letter.');

  const timeZone = safeTimeZone(letter.reveal_timezone);
  const mediaItems = await withPreviewUrls(supabase, media.data, now);

  const lock: LockSummary = {
    type: letter.lock_type,
    // The database requires a hash whenever the lock type is "password".
    hasPassword: letter.lock_type === 'password',
    question: letter.lock_question,
    hint: letter.lock_hint,
    answerCount,
  };

  return {
    id: letter.id,
    version: letter.version,
    status: letter.status,
    currentStep: letter.current_step,
    occasion: isLetterOccasion(letter.occasion) ? letter.occasion : null,
    occasionCustom: letter.occasion_custom,
    recipientName: letter.recipient_name,
    senderName: letter.sender_display_name,
    signature: letter.signature,
    deliveryChannel: letter.delivery_channel === 'email' ? 'email' : 'link',
    recipientEmail: letter.recipient_email,
    fontStyle: letter.font_style === 'sans' ? 'sans' : 'serif',
    templateSlug: letter.templates?.slug ?? DEFAULT_TEMPLATE_SLUG,
    theme: parseThemeOverrides(letter.theme_overrides),
    schedule: letter.scheduled_at
      ? { ...utcToZoned(new Date(letter.scheduled_at), timeZone), timeZone }
      : null,
    expiryPolicy: letter.expiry_policy as ExpiryPolicy,
    notifyOnOpen: letter.notify_on_open,
    pages: chapters.data.map((c) => ({ id: c.id, content: parseLetterDoc(c.content) })),
    surprise: surprise.data ? toStudioSurprise(surprise.data, timeZone) : null,
    lock,
    media: mediaItems,
    publishedAt: letter.published_at,
    firstOpenedAt: letter.first_opened_at,
  };
}

interface LetterSelect {
  id: string;
  owner_id: string;
  status: 'draft' | 'published' | 'revoked';
  current_step: number;
  occasion: string | null;
  occasion_custom: string | null;
  recipient_name: string | null;
  recipient_email: string | null;
  delivery_channel: string;
  signature: string | null;
  sender_display_name: string | null;
  font_style: string;
  template_id: string | null;
  theme_overrides: unknown;
  lock_type: 'none' | 'password' | 'question';
  lock_question: string | null;
  lock_hint: string | null;
  scheduled_at: string | null;
  reveal_timezone: string | null;
  expiry_policy: string;
  expires_at: string | null;
  first_opened_at: string | null;
  notify_on_open: boolean;
  published_at: string | null;
  revoked_at: string | null;
  archived_at: string | null;
  version: number;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
  templates: { slug: string } | null;
}

function toStudioSurprise(
  row: Database['public']['Tables']['letter_surprises']['Row'],
  timeZone: string,
): StudioSurprise {
  return {
    kind: row.kind,
    content: row.content,
    reveal: row.reveal,
    revealAt: row.reveal_at ? utcToZoned(new Date(row.reveal_at), timeZone) : null,
    countdownTo: row.countdown_to ? utcToZoned(new Date(row.countdown_to), timeZone).date : null,
    confirmFirst: row.confirm_first,
  };
}

/** Accepted answers are unreadable to users; only their number is shown. */
async function countLockAnswers(letterId: string): Promise<number> {
  const { count, error } = await createAdminClient()
    .from('letter_lock_answers')
    .select('id', { count: 'exact', head: true })
    .eq('letter_id', letterId);
  if (error) throw new Error('Could not load the lock.');
  return count ?? 0;
}

type MediaSelect = {
  id: string;
  media_type: 'photo' | 'audio' | 'video';
  status: 'pending' | 'ready' | 'failed';
  original_filename: string | null;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  caption: string | null;
  transcript: string | null;
  sort_order: number;
  storage_path: string;
  created_at: string;
};

/** Signed preview URLs for the owner (storage policy: own folder only). */
async function withPreviewUrls(
  supabase: Client,
  rows: MediaSelect[],
  now: Date,
): Promise<StudioMedia[]> {
  const readyPaths = rows.filter((r) => r.status === 'ready').map((r) => r.storage_path);
  const urls = new Map<string, string>();
  if (readyPaths.length > 0) {
    const { data } = await supabase.storage
      .from(MEDIA_BUCKET)
      .createSignedUrls(readyPaths, PREVIEW_URL_SECONDS);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
    }
  }
  return rows.map((row) => ({
    id: row.id,
    type: row.media_type,
    status:
      row.status === 'pending' &&
      now.getTime() - new Date(row.created_at).getTime() > STALE_UPLOAD_MS
        ? 'failed'
        : row.status,
    fileName: row.original_filename,
    mimeType: row.mime_type,
    size: Number(row.file_size),
    width: row.width,
    height: row.height,
    durationSeconds: row.duration_seconds === null ? null : Number(row.duration_seconds),
    caption: row.caption,
    transcript: row.transcript,
    sortOrder: row.sort_order,
    url: urls.get(row.storage_path) ?? null,
  }));
}
