'use server';

import { cookies } from 'next/headers';
import { redirect as nextRedirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getPathname } from '@/i18n/navigation';
import { isLocale, type Locale } from '@/i18n/routing';
import { getCurrentUser } from '@/lib/auth/session';
import { getPublicEnv, getTelegramLoginConfig, isSupabaseConfigured } from '@/lib/env';
import { createTranslator } from 'next-intl';
import en from '@/i18n/messages/en.json';
import uz from '@/i18n/messages/uz.json';
import { safeNextPath } from '@/lib/security/redirect';
import { createAdminClient } from '@/lib/supabase/admin';
import { escapeTelegramHtml, getTelegramProvider } from '@/lib/telegram/bot';
import { authorizeUrl, createPkce } from '@/lib/telegram/oidc';
import { logSend, telegramHash } from '@/features/notifications/server/send-email';
import { checkRateLimit, clientIp, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { TELEGRAM_CALLBACK_ROUTE } from '../routes';
import { realEmail } from '../telegram-identity';
import {
  encodeFlow,
  TELEGRAM_FLOW_COOKIE,
  TELEGRAM_FLOW_PATH,
  TELEGRAM_FLOW_SECONDS,
} from './telegram';

/**
 * "Telegram orqali davom etish" (sign-in and registration) and the Telegram
 * part of the account settings. Every action checks the session again.
 */

export type TelegramActionResult =
  | { ok: true }
  | {
      ok: false;
      code: 'unavailable' | 'rateLimited' | 'sessionExpired' | 'needsEmail' | 'blocked' | 'generic';
    };

const fail = (code: Extract<TelegramActionResult, { ok: false }>['code']) => ({
  ok: false as const,
  code,
});

async function currentLocale(): Promise<Locale> {
  const locale = await getLocale();
  return isLocale(locale) ? locale : 'uz';
}

/**
 * Leaves for Telegram: a fresh state and PKCE verifier go into a short-lived
 * httpOnly cookie, and the browser goes to Telegram's consent screen. `link`
 * adds Telegram to the signed-in account instead of signing in.
 */
export async function startTelegramAction(
  intent: unknown,
  next?: unknown,
): Promise<TelegramActionResult> {
  const config = getTelegramLoginConfig();
  if (!config || !isSupabaseConfigured()) return fail('unavailable');
  if (intent !== 'signIn' && intent !== 'link') return fail('generic');
  if (!(await checkRateLimit(RATE_LIMITS.telegramPerIp, await clientIp())))
    return fail('rateLimited');

  const locale = await currentLocale();
  let userId: string | null = null;
  let target: string;
  if (intent === 'link') {
    const user = await getCurrentUser();
    if (!user) return fail('sessionExpired');
    userId = user.id;
    target = getPathname({ href: '/settings/account', locale });
  } else {
    target = safeNextPath(next, getPathname({ href: '/dashboard', locale }));
  }

  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
  const { state, verifier, challenge } = createPkce();
  const jar = await cookies();
  jar.set(
    TELEGRAM_FLOW_COOKIE,
    encodeFlow({ state, verifier, intent, userId, next: target, locale }),
    {
      httpOnly: true,
      secure: appUrl.startsWith('https://'),
      sameSite: 'lax',
      path: TELEGRAM_FLOW_PATH,
      maxAge: TELEGRAM_FLOW_SECONDS,
    },
  );
  return nextRedirect(
    authorizeUrl({
      clientId: config.clientId,
      redirectUri: appUrl + TELEGRAM_CALLBACK_ROUTE,
      state,
      challenge,
    }),
  );
}

/**
 * "Uzish": only when the account can still be signed into another way (a
 * real email). Notifications move back to email.
 */
export async function unlinkTelegramAction(): Promise<TelegramActionResult> {
  if (!isSupabaseConfigured()) return fail('unavailable');
  const user = await getCurrentUser();
  if (!user) return fail('sessionExpired');
  try {
    const admin = createAdminClient();
    // As Auth has it now (an email added since sign-in counts).
    const { data: account } = await admin.auth.admin.getUserById(user.id);
    if (!realEmail(account.user?.email)) return fail('needsEmail');
    const removed = await admin.from('telegram_accounts').delete().eq('user_id', user.id);
    if (removed.error) return fail('generic');
    await admin.from('profiles').update({ notify_channel: 'email' }).eq('id', user.id);
    return { ok: true };
  } catch {
    return fail('unavailable');
  }
}

/**
 * "Tekshirish": a short message through the bot. Success means the bot may
 * write again; a refusal is remembered, and the page says to press Start.
 */
export async function testTelegramAction(): Promise<TelegramActionResult> {
  if (!isSupabaseConfigured()) return fail('unavailable');
  const user = await getCurrentUser();
  if (!user) return fail('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.telegramTestPerUser, user.id))) return fail('rateLimited');
  const provider = getTelegramProvider();
  if (provider.name === 'none') return fail('unavailable');

  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from('telegram_accounts')
      .select('telegram_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!data) return fail('generic');
    const locale = await currentLocale();
    const t = createTranslator({
      locale,
      messages: locale === 'en' ? en : uz,
      namespace: 'settings.account.telegram',
    });
    const chatId = String(data.telegram_id);
    const result = await provider.send({
      chatId,
      kind: 'telegram.test',
      html: escapeTelegramHtml(t('testMessage')),
    });
    await logSend('telegram', 'telegram.test', telegramHash(chatId), result);
    if (result.status === 'sent' || result.status === 'blocked') {
      await admin
        .from('telegram_accounts')
        .update({ messages_allowed: result.status === 'sent' })
        .eq('user_id', user.id);
    }
    if (result.status === 'sent') return { ok: true };
    return fail(result.status === 'blocked' ? 'blocked' : 'generic');
  } catch {
    return fail('unavailable');
  }
}
