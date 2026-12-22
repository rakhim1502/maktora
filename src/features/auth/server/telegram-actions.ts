'use server';

import { cookies } from 'next/headers';
import { redirect as nextRedirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { createTranslator } from 'next-intl';
import en from '@/i18n/messages/en.json';
import uz from '@/i18n/messages/uz.json';
import { getPathname } from '@/i18n/navigation';
import { isLocale, type Locale } from '@/i18n/routing';
import { getCurrentUser } from '@/lib/auth/session';
import { getPublicEnv, getTelegramBotConfig, isSupabaseConfigured } from '@/lib/env';
import { safeEqual, sha256Hex } from '@/lib/security/hash';
import { safeNextPath } from '@/lib/security/redirect';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ensureBotSetup, escapeTelegramHtml, getTelegramProvider } from '@/lib/telegram/bot';
import { verifyInitData } from '@/lib/telegram/mini-app';
import { logSend, telegramHash } from '@/features/notifications/server/send-email';
import { checkRateLimit, clientIp, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { realEmail } from '../telegram-identity';
import {
  botStartUrl,
  cleanCode,
  codeHash,
  decodeLoginCookie,
  encodeLoginCookie,
  LOGIN_COOKIE,
  LOGIN_SECONDS,
  MAX_ATTEMPTS,
  newLoginSecrets,
  normalizePhone,
  phoneHash,
  phoneKey,
  webhookSecret,
} from '../telegram-login';
import { findOrCreateTelegramUser, linkTelegramAccount, openSession } from './telegram';

/**
 * "Telegram orqali kirish" (sign-in, registration, linking in settings) and
 * the Telegram part of the account settings. Every action checks the
 * session again.
 *
 * Sign-in: the phone number here, then the bot confirms it and sends a code,
 * then the code here, in the same browser (see ../telegram-login.ts).
 */

type FailCode =
  | 'unavailable'
  | 'rateLimited'
  | 'sessionExpired'
  | 'needsEmail'
  | 'blocked'
  | 'invalidPhone'
  | 'invalidCode'
  | 'notConfirmed'
  | 'expired'
  | 'tooManyAttempts'
  | 'taken'
  | 'generic';

export type TelegramActionResult = { ok: true } | { ok: false; code: FailCode };
export type TelegramStartResult = { ok: true; botUrl: string } | { ok: false; code: FailCode };

const fail = (code: FailCode) => ({ ok: false as const, code });

async function currentLocale(): Promise<Locale> {
  const locale = await getLocale();
  return isLocale(locale) ? locale : 'uz';
}

function secureCookie(): boolean {
  return getPublicEnv().NEXT_PUBLIC_APP_URL.startsWith('https://');
}

/**
 * Step 1: the phone number. Makes the request, keeps its secret in an
 * httpOnly cookie and answers with the link that opens the bot. `link` adds
 * Telegram to the signed-in account instead of signing in.
 */
export async function startTelegramLoginAction(
  intent: unknown,
  phone: unknown,
  next?: unknown,
): Promise<TelegramStartResult> {
  const config = getTelegramBotConfig();
  const key = phoneKey();
  if (!config?.username || !key || !isSupabaseConfigured()) return fail('unavailable');
  if (intent !== 'signIn' && intent !== 'link') return fail('generic');
  const digits = normalizePhone(phone);
  if (!digits) return fail('invalidPhone');
  const hash = phoneHash(key, digits);
  if (
    !(await checkRateLimit(RATE_LIMITS.telegramPerIp, await clientIp())) ||
    !(await checkRateLimit(RATE_LIMITS.telegramPerPhone, hash))
  ) {
    return fail('rateLimited');
  }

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
  // Telegram must know where to send what people write to the bot.
  const hooked = await ensureBotSetup(config.token, appUrl, webhookSecret(config.token));
  if (!hooked) return fail('unavailable');

  const { secret, browserHash, startToken } = newLoginSecrets();
  try {
    const { data, error } = await createAdminClient()
      .from('telegram_logins')
      .insert({
        browser_hash: browserHash,
        start_token: startToken,
        phone_hash: hash,
        intent,
        user_id: userId,
        next_path: target,
        locale,
      })
      .select('id')
      .single();
    if (error || !data) return fail('unavailable');
    (await cookies()).set(LOGIN_COOKIE, encodeLoginCookie(data.id, secret), {
      httpOnly: true,
      secure: secureCookie(),
      sameSite: 'lax',
      path: '/',
      maxAge: LOGIN_SECONDS,
    });
  } catch {
    return fail('unavailable');
  }
  return { ok: true, botUrl: botStartUrl(config.username, startToken) };
}

/**
 * Step 2: the code from the bot, in the browser that typed the number.
 * Signing in redirects (to the two-step code first if the account has one);
 * linking answers `ok`.
 */
export async function verifyTelegramCodeAction(input: unknown): Promise<TelegramActionResult> {
  if (!isSupabaseConfigured()) return fail('unavailable');
  const code = cleanCode(input);
  if (!code) return fail('invalidCode');
  if (!(await checkRateLimit(RATE_LIMITS.telegramCodePerIp, await clientIp())))
    return fail('rateLimited');

  const jar = await cookies();
  const held = decodeLoginCookie(jar.get(LOGIN_COOKIE)?.value);
  if (!held) return fail('expired');

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return fail('unavailable');
  }
  const { data: login } = await admin
    .from('telegram_logins')
    .select(
      'id, browser_hash, intent, user_id, next_path, locale, telegram_id, display_name, code_hash, code_expires_at, attempts, used_at, expires_at',
    )
    .eq('id', held.id)
    .maybeSingle();
  const now = Date.now();
  if (
    !login ||
    !safeEqual(sha256Hex(held.secret), login.browser_hash) ||
    login.used_at ||
    Date.parse(login.expires_at) <= now
  ) {
    return fail('expired');
  }
  if (!login.code_hash || !login.code_expires_at || !login.telegram_id) return fail('notConfirmed');
  if (login.attempts >= MAX_ATTEMPTS) return fail('tooManyAttempts');
  if (Date.parse(login.code_expires_at) <= now) return fail('expired');

  // Count the try before comparing, so parallel guesses cannot skip the limit.
  const counted = await admin
    .from('telegram_logins')
    .update({ attempts: login.attempts + 1 })
    .eq('id', login.id)
    .eq('attempts', login.attempts)
    .is('used_at', null)
    .select('id')
    .maybeSingle();
  if (!counted.data) return fail('invalidCode');
  if (!safeEqual(codeHash(login.id, code), login.code_hash)) {
    return fail(login.attempts + 1 >= MAX_ATTEMPTS ? 'tooManyAttempts' : 'invalidCode');
  }

  const used = await admin
    .from('telegram_logins')
    .update({ used_at: new Date(now).toISOString() })
    .eq('id', login.id)
    .is('used_at', null)
    .select('id')
    .maybeSingle();
  if (!used.data) return fail('expired');
  jar.set(LOGIN_COOKIE, '', { path: '/', maxAge: 0 });

  const identity = { telegramId: String(login.telegram_id), name: login.display_name };
  const locale: Locale = login.locale === 'en' ? 'en' : 'uz';

  if (login.intent === 'link') {
    const user = await getCurrentUser();
    if (!user || user.id !== login.user_id) return fail('sessionExpired');
    const outcome = await linkTelegramAccount(admin, user.id, identity);
    return outcome === 'linked' ? { ok: true } : fail(outcome === 'taken' ? 'taken' : 'generic');
  }

  const account = await findOrCreateTelegramUser(admin, identity, locale);
  if (!account) return fail('unavailable');
  const server = await createSupabaseServerClient();
  if (!(await openSession(admin, server, account.userId))) return fail('unavailable');
  const next = safeNextPath(login.next_path, getPathname({ href: '/dashboard', locale }));
  const { data: level } = await server.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level?.nextLevel === 'aal2' && level.currentLevel !== 'aal2') {
    return nextRedirect(
      getPathname({ href: { pathname: '/login/verify', query: { next } }, locale }),
    );
  }
  return nextRedirect(next);
}

export type MiniAppResult = { ok: true; next: string } | { ok: false; code: FailCode };

/**
 * The Mini App (/tg): Telegram's signed launch data says who opened it, so
 * the account for that Telegram id is signed in (or made) at once, without a
 * phone number or code. Answers where to go next; the page navigates there.
 */
export async function signInWithMiniAppAction(
  initData: unknown,
  next?: unknown,
): Promise<MiniAppResult> {
  const config = getTelegramBotConfig();
  if (!config || !isSupabaseConfigured()) return fail('unavailable');
  const launch = verifyInitData(initData, config.token);
  if (!launch) return fail('expired');
  if (!(await checkRateLimit(RATE_LIMITS.telegramMiniAppPerIp, await clientIp())))
    return fail('rateLimited');

  const locale = await currentLocale();
  const target = safeNextPath(next, getPathname({ href: '/dashboard', locale }));
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return fail('unavailable');
  }

  // Already signed in here as this person: nothing to do.
  const current = await getCurrentUser();
  if (current) {
    const { data } = await admin
      .from('telegram_accounts')
      .select('user_id')
      .eq('telegram_id', Number(launch.telegramId))
      .maybeSingle();
    if (data?.user_id === current.id) return { ok: true, next: target };
  }

  const account = await findOrCreateTelegramUser(
    admin,
    { telegramId: launch.telegramId, name: launch.name },
    locale,
  );
  if (!account) return fail('unavailable');
  const server = await createSupabaseServerClient();
  if (!(await openSession(admin, server, account.userId))) return fail('unavailable');
  const { data: level } = await server.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level?.nextLevel === 'aal2' && level.currentLevel !== 'aal2') {
    return {
      ok: true,
      next: getPathname({ href: { pathname: '/login/verify', query: { next: target } }, locale }),
    };
  }
  return { ok: true, next: target };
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
