import { NextResponse, type NextRequest } from 'next/server';
import { getCronSecret, isSupabaseConfigured } from '@/lib/env';
import { safeEqual } from '@/lib/security/hash';
import { createAdminClient } from '@/lib/supabase/admin';
import { RETENTION_DAYS, retentionCutoff } from '@/features/letters/schedule';
import { MEDIA_BUCKET } from '@/features/letters/server/queries';

/**
 * Daily job: keeps each sender's promise in Settings → Privacy → "Keeping
 * letters". Opened letters whose first opening is older than the sender's
 * chosen period are deleted with everything in them (pages, files, replies,
 * views); their links then show "not found". "Never" keeps them.
 * It also clears finished or expired Telegram sign-in requests.
 * Called by the platform's cron with `Authorization: Bearer <CRON_SECRET>`.
 */

const OWNER_CHUNK = 100;
const BATCH = 200;

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const secret = getCronSecret();
  const given = request.headers.get('authorization')?.replace(/^Bearer\s+/u, '') ?? '';
  if (!secret || !safeEqual(given, secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!isSupabaseConfigured())
    return NextResponse.json({ error: 'not configured' }, { status: 503 });

  const admin = createAdminClient();
  const now = new Date();
  let deleted = 0;
  let failed = 0;

  for (const policy of Object.keys(RETENTION_DAYS)) {
    const cutoff = retentionCutoff(policy, now);
    if (!cutoff) continue;
    const owners = await admin.from('profiles').select('id').eq('retention_policy', policy);
    if (owners.error) {
      failed++;
      continue;
    }
    const ids = owners.data.map((o) => o.id);
    for (let i = 0; i < ids.length && deleted < BATCH; i += OWNER_CHUNK) {
      const due = await admin
        .from('letters')
        .select('id, owner_id, letter_media(storage_path)')
        .in('owner_id', ids.slice(i, i + OWNER_CHUNK))
        .lt('first_opened_at', cutoff.toISOString())
        .limit(BATCH - deleted);
      if (due.error) {
        failed++;
        continue;
      }
      for (const letter of due.data) {
        const removed = await admin
          .from('letters')
          .delete()
          .eq('id', letter.id)
          .eq('owner_id', letter.owner_id)
          .select('id')
          .maybeSingle();
        if (removed.error || !removed.data) {
          failed++;
          continue;
        }
        deleted++;
        // Files last, and only inside this letter's own folder.
        const paths = letter.letter_media
          .map((m) => m.storage_path)
          .filter((p) => p.startsWith(`${letter.owner_id}/${letter.id}/`));
        if (paths.length > 0) {
          const files = await admin.storage.from(MEDIA_BUCKET).remove(paths);
          if (files.error) console.error('[housekeeping] letter files not removed');
        }
      }
    }
  }

  // Telegram sign-in requests live 15 minutes; nothing in them is kept after.
  const logins = await admin.from('telegram_logins').delete().lt('expires_at', now.toISOString());
  if (logins.error) console.error('[housekeeping] telegram sign-in requests not cleared');

  return NextResponse.json({ deleted, failed });
}
