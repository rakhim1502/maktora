import { realEmail } from '@/features/auth/telegram-identity';
import { createAdminClient } from '@/lib/supabase/admin';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { parseLetterDoc, plainText } from '@/features/letters/document';
import { MEDIA_BUCKET } from '@/features/letters/server/queries';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';

/**
 * D8 "Hammasini yuklab olish": everything the account holds, as one JSON
 * file. Read as the user (Row Level Security), so it can only ever contain
 * their own data. Photos, voice notes and films are listed with links that
 * work for 24 hours, rather than packed into the file.
 *
 * Never included: link and lock secrets (users cannot read them at all).
 */

export const dynamic = 'force-dynamic';

const FILE_LINK_SECONDS = 24 * 60 * 60;

const LETTER_COLUMNS =
  'id, status, occasion, occasion_custom, recipient_name, recipient_email, delivery_channel, ' +
  'title, signature, sender_display_name, font_style, theme_overrides, lock_type, lock_question, ' +
  'lock_hint, scheduled_at, reveal_timezone, expiry_policy, expires_at, first_opened_at, ' +
  'notify_on_open, published_at, revoked_at, archived_at, delivered_at, created_at, updated_at, ' +
  'templates(slug)';

export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!(await checkRateLimit(RATE_LIMITS.exportPerUser, user.id))) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  const supabase = await createSupabaseServerClient();
  const [profile, letters, chapters, surprises, media, views, events, reactions, credits, subs] =
    await Promise.all([
      supabase
        .from('profiles')
        .select(
          'display_name, locale, timezone, signature_style, notify_on_open, notify_on_reaction, notify_before_reveal, notify_product, analytics_level, retention_policy, created_at',
        )
        .eq('id', user.id)
        .maybeSingle(),
      supabase.from('letters').select(LETTER_COLUMNS).order('created_at'),
      supabase.from('letter_chapters').select('letter_id, content, sort_order').order('sort_order'),
      supabase
        .from('letter_surprises')
        .select('letter_id, kind, content, reveal, reveal_at, countdown_to, confirm_first'),
      supabase
        .from('letter_media')
        .select(
          'letter_id, media_type, storage_path, original_filename, mime_type, file_size, width, height, duration_seconds, caption, transcript, status, sort_order, created_at',
        )
        .order('sort_order'),
      supabase.from('letter_views').select('letter_id, opened_at').order('opened_at'),
      supabase
        .from('letter_events')
        .select('letter_id, type, value, created_at')
        .order('created_at'),
      supabase
        .from('letter_reactions')
        .select('letter_id, reaction_type, message, created_at')
        .order('created_at'),
      supabase.from('letter_credits').select('source, consumed_at, letter_id, created_at'),
      supabase.from('subscriptions').select('plan_id, status, current_period_end, created_at'),
    ]);
  const results = [
    profile,
    letters,
    chapters,
    surprises,
    media,
    views,
    events,
    reactions,
    credits,
    subs,
  ];
  if (results.some((r) => r.error)) {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }

  const files = (media.data ?? []).filter((m) => m.status === 'ready');
  const signed = files.length
    ? await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(
        files.map((m) => m.storage_path),
        FILE_LINK_SECONDS,
      )
    : { data: [], error: null };
  const urlByPath = new Map(
    (signed.data ?? []).flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl]] : [])),
  );

  const byLetter = <T extends { letter_id: string | null }>(rows: T[] | null, id: string) =>
    (rows ?? []).filter((r) => r.letter_id === id).map(({ letter_id: _, ...rest }) => rest);

  // Telegram link (server-only table, read for this verified user).
  let telegram: { telegramId: number; name: string | null; linkedAt: string } | null = null;
  try {
    const { data } = await createAdminClient()
      .from('telegram_accounts')
      .select('telegram_id, display_name, linked_at')
      .eq('user_id', user.id)
      .maybeSingle();
    if (data)
      telegram = {
        telegramId: data.telegram_id,
        name: data.display_name,
        linkedAt: data.linked_at,
      };
  } catch {
    // Without the service key there is no Telegram link to export.
  }

  const body = {
    exportedAt: new Date().toISOString(),
    account: { email: realEmail(user.email), telegram, ...profile.data },
    plan: { subscriptions: subs.data, letterCredits: credits.data },
    letters: ((letters.data ?? []) as unknown as ({ id: string } & Record<string, unknown>)[]).map(
      (letter) => ({
        ...letter,
        pages: byLetter(chapters.data, letter.id).map((c) => {
          const doc = parseLetterDoc(c.content);
          return { text: plainText(doc), document: doc };
        }),
        surprise: byLetter(surprises.data, letter.id)[0] ?? null,
        files: byLetter(files, letter.id).map(({ storage_path, ...file }) => ({
          ...file,
          downloadUrl: urlByPath.get(storage_path) ?? null,
        })),
        opened: byLetter(views.data, letter.id),
        moments: byLetter(events.data, letter.id),
        replies: byLetter(reactions.data, letter.id),
      }),
    ),
  };

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="maktora-${date}.json"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
