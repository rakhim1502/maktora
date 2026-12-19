import 'server-only';

import { getPublicEnv, getTokenEncryptionKey } from '@/lib/env';
import { decryptToken, parseEncryptionKey } from '@/lib/security/tokens';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { safeTimeZone } from '@/lib/utils/time';
import { letterUrl } from '../share';
import {
  DEFAULT_TEMPLATE_SLUG,
  parseThemeOverrides,
  resolveTheme,
  type ResolvedTheme,
} from '../theme';

/** What S10 (and later the dashboard's "copy link") shows the owner. */
export interface SealedLetter {
  id: string;
  status: 'draft' | 'published' | 'revoked';
  recipientName: string;
  /** The recipient's link, or null if it cannot be recovered (key missing or rotated). */
  url: string | null;
  opensAt: string | null;
  timeZone: string;
  deliveryChannel: 'link' | 'email';
  deliveredAt: string | null;
  locked: boolean;
  theme: ResolvedTheme;
}

/**
 * The owner's sealed letter, with its link decrypted on the server. Ownership
 * is proven first as the user (RLS); only then is the encrypted token read
 * with the service role, which users can never read themselves.
 */
export async function loadSealedLetter(
  letterId: string,
  locale: 'uz' | 'en',
): Promise<SealedLetter | null> {
  const supabase = await createSupabaseServerClient();
  const { data: letter, error } = await supabase
    .from('letters')
    .select(
      'id, owner_id, status, recipient_name, scheduled_at, reveal_timezone, delivery_channel, delivered_at, lock_type, theme_overrides, templates(slug)',
    )
    .eq('id', letterId)
    .maybeSingle<{
      id: string;
      owner_id: string;
      status: 'draft' | 'published' | 'revoked';
      recipient_name: string | null;
      scheduled_at: string | null;
      reveal_timezone: string | null;
      delivery_channel: string;
      delivered_at: string | null;
      lock_type: string;
      theme_overrides: unknown;
      templates: { slug: string } | null;
    }>();
  if (error) throw new Error('Could not load the letter.');
  if (!letter) return null;

  let url: string | null = null;
  if (letter.status === 'published') {
    try {
      const key = parseEncryptionKey(getTokenEncryptionKey() ?? undefined);
      const { data } = await createAdminClient()
        .from('letters')
        .select('token_ciphertext')
        .eq('id', letterId)
        .eq('owner_id', letter.owner_id)
        .single();
      const token = data?.token_ciphertext
        ? decryptToken(data.token_ciphertext, key, letterId)
        : null;
      url = token ? letterUrl(getPublicEnv().NEXT_PUBLIC_APP_URL, token, locale) : null;
    } catch {
      url = null;
    }
  }

  const recipientName = letter.recipient_name ?? '';
  return {
    id: letter.id,
    status: letter.status,
    recipientName,
    url,
    opensAt: letter.scheduled_at,
    timeZone: safeTimeZone(letter.reveal_timezone),
    deliveryChannel: letter.delivery_channel === 'email' ? 'email' : 'link',
    deliveredAt: letter.delivered_at,
    locked: letter.lock_type !== 'none',
    theme: resolveTheme(
      letter.templates?.slug ?? DEFAULT_TEMPLATE_SLUG,
      parseThemeOverrides(letter.theme_overrides),
      recipientName,
    ),
  };
}
