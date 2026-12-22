import 'server-only';

import { realEmail } from '@/features/auth/telegram-identity';
import { getTelegramBotConfig, isTelegramLoginEnabled } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type {
  AccountSettings,
  AnalyticsLevel,
  RetentionPolicy,
  TelegramSettings,
} from '../settings';

/** D7/D8: the signed-in user's settings, read as them (RLS). Null if not signed in. */
export async function getAccountSettings(userId: string): Promise<AccountSettings | null> {
  const supabase = await createSupabaseServerClient();
  const [profile, account, factors, telegram] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'display_name, signature_style, notify_on_open, notify_on_reaction, notify_before_reveal, analytics_level, retention_policy, notify_channel',
      )
      .eq('id', userId)
      .maybeSingle(),
    // The user as Auth has it now: an email added since sign-in shows at once.
    supabase.auth.getUser(),
    supabase.auth.mfa.listFactors(),
    telegramSettings(userId),
  ]);
  if (profile.error) throw new Error('Could not load the settings.');
  if (!profile.data) return null;
  const p = profile.data;
  return {
    displayName: p.display_name ?? '',
    email: realEmail(account.data.user?.email),
    signatureStyle: p.signature_style === 'serif' ? 'serif' : 'script',
    notifyOnOpen: p.notify_on_open,
    notifyOnReaction: p.notify_on_reaction,
    notifyBeforeReveal: p.notify_before_reveal,
    analyticsLevel: p.analytics_level as AnalyticsLevel,
    retentionPolicy: p.retention_policy as RetentionPolicy,
    twoStep: (factors.data?.totp ?? []).some((f) => f.status === 'verified'),
    notifyChannel: p.notify_channel === 'telegram' ? 'telegram' : 'email',
    telegram,
  };
}

/**
 * The account's Telegram link. The table is server-only, so it is read with
 * the service role, for the id requireUser() has just verified.
 */
async function telegramSettings(userId: string): Promise<TelegramSettings> {
  const bot = getTelegramBotConfig();
  const settings: TelegramSettings = {
    available: isTelegramLoginEnabled(),
    linked: false,
    name: null,
    messagesAllowed: true,
    botUrl: bot?.username ? `https://t.me/${bot.username}` : null,
  };
  try {
    const { data } = await createAdminClient()
      .from('telegram_accounts')
      .select('display_name, messages_allowed')
      .eq('user_id', userId)
      .maybeSingle();
    if (data) {
      settings.linked = true;
      settings.name = data.display_name;
      settings.messagesAllowed = data.messages_allowed;
    }
  } catch {
    // No service key: Telegram cannot be linked here either.
  }
  return settings;
}
