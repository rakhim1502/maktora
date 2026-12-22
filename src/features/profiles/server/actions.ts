'use server';

import { isAuthApiError } from '@supabase/supabase-js';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';
import { getPathname, redirect } from '@/i18n/navigation';
import { isLocale } from '@/i18n/routing';
import { getCurrentUser } from '@/lib/auth/session';
import { getPublicEnv, isSupabaseConfigured } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { Database } from '@/types/database';
import { emailSchema, NAME_MAX } from '@/features/auth/schemas';
import { CONFIRM_ROUTE, EMAIL_ADD_ROUTE } from '@/features/auth/routes';
import { isPlaceholderEmail } from '@/features/auth/telegram-identity';
import { sendEmail } from '@/features/notifications/server/send-email';
import { renderAuthEmail } from '@/lib/email/auth-emails';
import { MEDIA_BUCKET } from '@/features/letters/server/queries';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { emailAddKey, signEmailAdd } from '../email-add-token';
import { matchesDeletePhrase } from '../settings';

/**
 * Account and privacy settings (D7, D8). Each runs as the signed-in user, so
 * Row Level Security limits every write to their own profile; deleting the
 * account additionally uses the service role, after the typed confirmation.
 */

export type SettingsErrorCode =
  'sessionExpired' | 'invalid' | 'rateLimited' | 'unavailable' | 'emailTaken' | 'generic';

export type SettingsResult = { ok: true } | { ok: false; code: SettingsErrorCode };

const fail = (code: SettingsErrorCode) => ({ ok: false as const, code });

async function signedIn() {
  if (!isSupabaseConfigured()) return null;
  return getCurrentUser();
}

const settingsPatchSchema = z
  .object({
    displayName: z.string().trim().min(1).max(NAME_MAX),
    signatureStyle: z.enum(['script', 'serif']),
    notifyOnOpen: z.boolean(),
    notifyOnReaction: z.boolean(),
    notifyBeforeReveal: z.boolean(),
    analyticsLevel: z.enum(['full', 'basic', 'off']),
    retentionPolicy: z.enum(['never', 'one_year', 'after_open_30d']),
    notifyChannel: z.enum(['email', 'telegram']),
  })
  .partial()
  .strict();

export type SettingsPatch = z.input<typeof settingsPatchSchema>;

/** Saves one or more settings; the page saves each change as it is made. */
export async function updateSettingsAction(patch: SettingsPatch): Promise<SettingsResult> {
  const parsed = settingsPatchSchema.safeParse(patch);
  if (!parsed.success || Object.keys(parsed.data).length === 0) return fail('invalid');
  const user = await signedIn();
  if (!user) return fail('sessionExpired');

  const p = parsed.data;
  const update: Database['public']['Tables']['profiles']['Update'] = {};
  if (p.displayName !== undefined) update.display_name = p.displayName;
  if (p.signatureStyle !== undefined) update.signature_style = p.signatureStyle;
  if (p.notifyOnOpen !== undefined) update.notify_on_open = p.notifyOnOpen;
  if (p.notifyOnReaction !== undefined) update.notify_on_reaction = p.notifyOnReaction;
  if (p.notifyBeforeReveal !== undefined) update.notify_before_reveal = p.notifyBeforeReveal;
  if (p.analyticsLevel !== undefined) update.analytics_level = p.analyticsLevel;
  if (p.retentionPolicy !== undefined) update.retention_policy = p.retentionPolicy;
  if (p.notifyChannel !== undefined) {
    // Telegram only with a linked account; email only with a real address.
    if (p.notifyChannel === 'telegram' && !(await hasTelegram(user.id))) return fail('invalid');
    if (p.notifyChannel === 'email' && isPlaceholderEmail(await currentEmail(user.id, user.email)))
      return fail('invalid');
    update.notify_channel = p.notifyChannel;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('profiles')
    .update(update)
    .eq('id', user.id)
    .select('id')
    .maybeSingle();
  if (error || !data) return fail('generic');
  return { ok: true };
}

/**
 * "Email": Supabase sends a confirmation link to the new address (and a
 * notice to the old one); nothing changes until it is followed.
 */
export async function changeEmailAction(email: unknown): Promise<SettingsResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return fail('invalid');
  if (isPlaceholderEmail(parsed.data)) return fail('invalid');
  const user = await signedIn();
  if (!user) return fail('sessionExpired');
  // The same address, differing only in upper/lower case: nothing to confirm.
  if (parsed.data.toLowerCase() === user.email?.toLowerCase()) return { ok: true };
  if (!(await checkRateLimit(RATE_LIMITS.emailChangePerUser, user.id))) return fail('rateLimited');

  // An account made with Telegram has no address to confirm from: it adds one.
  if (isPlaceholderEmail(await currentEmail(user.id, user.email))) {
    return addEmailToTelegramAccount(user.id, parsed.data);
  }

  const locale = await getLocale();
  const next = getPathname({
    href: '/settings/account',
    locale: isLocale(locale) ? locale : 'uz',
  });
  const redirectTo = new URL(CONFIRM_ROUTE, getPublicEnv().NEXT_PUBLIC_APP_URL);
  redirectTo.searchParams.set('next', next);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser(
    { email: parsed.data },
    { emailRedirectTo: redirectTo.toString() },
  );
  if (!error) return { ok: true };
  if (isAuthApiError(error)) {
    if (error.status === 429) return fail('rateLimited');
    if (error.code === 'email_exists') return fail('emailTaken');
    if (error.code === 'email_address_invalid') return fail('invalid');
  }
  return fail('generic');
}

async function hasTelegram(userId: string): Promise<boolean> {
  try {
    const { data } = await createAdminClient()
      .from('telegram_accounts')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    return Boolean(data);
  } catch {
    return false;
  }
}

/** The account's address as Auth has it now (the session's copy can lag behind). */
async function currentEmail(userId: string, fallback: string | null): Promise<string | null> {
  try {
    const { data } = await createAdminClient().auth.admin.getUserById(userId);
    return data.user?.email ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * "Email qo‘shish" on a Telegram account: one signed link to the new address
 * (see ../email-add-token.ts). Nothing changes until it is followed.
 */
async function addEmailToTelegramAccount(userId: string, email: string): Promise<SettingsResult> {
  const key = emailAddKey();
  if (!key) return fail('unavailable');
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : 'uz';
  const url = new URL(EMAIL_ADD_ROUTE, getPublicEnv().NEXT_PUBLIC_APP_URL);
  url.searchParams.set('token', signEmailAdd(key, { userId, email, locale }));

  const supabase = await createSupabaseServerClient();
  const profile = await supabase
    .from('profiles')
    .select('display_name')
    .eq('id', userId)
    .maybeSingle();
  const name = profile.data?.display_name ?? null;

  const result = await sendEmail({
    to: email,
    ...renderAuthEmail({ kind: 'emailAdd', locale, name, url: url.toString(), newEmail: email }),
    kind: 'auth.emailAdd',
  });
  if (result.status === 'sent') return { ok: true };
  // Development without a provider: the dev provider printed the link to the
  // server console, as it does for Supabase's own emails.
  if (result.status === 'not_sent' && process.env.NODE_ENV !== 'production') return { ok: true };
  return fail('unavailable');
}

/**
 * "Hisobni o‘chirish": every letter, file and reply, then the account itself.
 * Sealed letters stop opening at once. Cannot be undone.
 */
export async function deleteAccountAction(phrase: unknown): Promise<SettingsResult> {
  if (!matchesDeletePhrase(phrase)) return fail('invalid');
  const user = await signedIn();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.accountDeletePerUser, user.id)))
    return fail('rateLimited');

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return fail('unavailable');
  }

  // Files first, while their rows still say where they are.
  const supabase = await createSupabaseServerClient();
  const media = await supabase.from('letter_media').select('storage_path');
  if (media.error) return fail('generic');
  const paths = media.data.map((m) => m.storage_path).filter((p) => p.startsWith(`${user.id}/`));
  for (let i = 0; i < paths.length; i += 100) {
    const removed = await admin.storage.from(MEDIA_BUCKET).remove(paths.slice(i, i + 100));
    if (removed.error) return fail('generic');
  }

  // Letters as the user (their own only), then the account: profile, credits
  // and anything else of theirs go with it (on delete cascade).
  const letters = await supabase.from('letters').delete().eq('owner_id', user.id);
  if (letters.error) return fail('generic');
  const deleted = await admin.auth.admin.deleteUser(user.id);
  if (deleted.error) return fail('generic');

  await supabase.auth.signOut();
  const locale = await getLocale();
  redirect({ href: '/', locale: isLocale(locale) ? locale : 'uz' });
  return { ok: true };
}
