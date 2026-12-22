import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import {
  decodeFlow,
  findOrCreateTelegramUser,
  linkTelegramAccount,
  openSession,
  TELEGRAM_FLOW_COOKIE,
  TELEGRAM_FLOW_PATH,
  type TelegramFlow,
} from '@/features/auth/server/telegram';
import { TELEGRAM_CALLBACK_ROUTE } from '@/features/auth/routes';
import { checkRateLimit, clientIp, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { getPathname } from '@/i18n/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { getPublicEnv, getTelegramLoginConfig, isSupabaseConfigured } from '@/lib/env';
import { safeEqual } from '@/lib/security/hash';
import { safeNextPath } from '@/lib/security/redirect';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { exchangeCode, verifyIdToken } from '@/lib/telegram/oidc';

/**
 * Telegram sends the person back here with a one-time code (or an error).
 *
 *  1. The state must match the one in our httpOnly cookie (CSRF), which is
 *     then deleted: a code is usable once, from the browser that left.
 *  2. The code is exchanged with the client secret and PKCE verifier, and the
 *     ID token's signature, issuer, audience and age are checked.
 *  3. Sign-in: the account for that Telegram id is found or made, and the
 *     session cookie set. Accounts with two-step sign-in go on to the code.
 *     Link (settings): the signed-in account that started it gets Telegram.
 *
 * Nothing from Telegram (code, token, ids) is logged or put in a URL.
 */
export async function GET(request: NextRequest) {
  const jar = await cookies();
  const flow = decodeFlow(jar.get(TELEGRAM_FLOW_COOKIE)?.value);
  jar.set(TELEGRAM_FLOW_COOKIE, '', { path: TELEGRAM_FLOW_PATH, maxAge: 0 });

  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));
  const failed = (f: TelegramFlow | null) =>
    f?.intent === 'link'
      ? go(
          getPathname({
            href: { pathname: '/settings/account', query: { telegram: 'failed' } },
            locale: f.locale,
          }),
        )
      : go(
          getPathname({
            href: { pathname: '/login', query: { error: 'oauth' } },
            locale: f?.locale ?? 'uz',
          }),
        );

  if (!flow) return failed(null);
  const params = request.nextUrl.searchParams;
  const code = params.get('code');
  const state = params.get('state');
  // Cancelled on Telegram's side, or a state that is not ours.
  if (params.get('error') || !code || !state || !safeEqual(state, flow.state)) {
    return failed(flow);
  }

  const config = getTelegramLoginConfig();
  if (!config || !isSupabaseConfigured()) return failed(flow);
  if (!(await checkRateLimit(RATE_LIMITS.telegramPerIp, await clientIp()))) return failed(flow);

  const idToken = await exchangeCode({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    code,
    redirectUri: getPublicEnv().NEXT_PUBLIC_APP_URL + TELEGRAM_CALLBACK_ROUTE,
    verifier: flow.verifier,
  });
  const identity = idToken ? await verifyIdToken(idToken, config.clientId) : null;
  if (!identity) return failed(flow);

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return failed(flow);
  }

  if (flow.intent === 'link') {
    const user = await getCurrentUser();
    if (!user || user.id !== flow.userId) return failed(flow);
    const outcome = await linkTelegramAccount(admin, user.id, identity);
    return go(
      getPathname({
        href: { pathname: '/settings/account', query: { telegram: outcome } },
        locale: flow.locale,
      }),
    );
  }

  const account = await findOrCreateTelegramUser(admin, identity, flow.locale);
  if (!account) return failed(flow);
  const server = await createSupabaseServerClient();
  if (!(await openSession(admin, server, account.userId))) return failed(flow);

  const next = safeNextPath(flow.next, getPathname({ href: '/dashboard', locale: flow.locale }));
  // Two-step sign-in: Telegram stands in for the password, the code is still owed.
  const level = await server.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level.data?.nextLevel === 'aal2' && level.data.currentLevel !== 'aal2') {
    return go(
      getPathname({ href: { pathname: '/login/verify', query: { next } }, locale: flow.locale }),
    );
  }
  return go(next);
}
