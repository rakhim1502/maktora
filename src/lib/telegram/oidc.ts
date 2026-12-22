import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

/**
 * "Log In With Telegram" over OpenID Connect (core.telegram.org/bots/telegram-login):
 * authorization code with PKCE (S256), a full-page redirect, the code
 * exchanged on the server with the client secret, and the ID token verified
 * against Telegram's published keys. No Telegram script runs on our pages.
 */

export const TELEGRAM_ISSUER = 'https://oauth.telegram.org';
export const TELEGRAM_AUTHORIZE_URL = 'https://oauth.telegram.org/auth';
export const TELEGRAM_TOKEN_URL = 'https://oauth.telegram.org/token';
export const TELEGRAM_JWKS_URL = 'https://oauth.telegram.org/.well-known/jwks.json';

/**
 * openid: required. profile: the numeric Telegram id and the name.
 * telegram:bot_access: lets the bot message the person (notifications).
 * Not asked: phone.
 */
export const TELEGRAM_SCOPES = 'openid profile telegram:bot_access';

/** Algorithms BotFather offers that carry the profile claims (ES256K/EdDSA do not). */
const ALGORITHMS = ['RS256', 'ES256'];

const base64url = (bytes: Buffer) => bytes.toString('base64url');

export interface PkcePair {
  state: string;
  verifier: string;
  challenge: string;
}

/** A fresh CSRF state and PKCE verifier (256 bits each) and the S256 challenge. */
export function createPkce(): PkcePair {
  const state = base64url(randomBytes(32));
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash('sha256').update(verifier).digest());
  return { state, verifier, challenge };
}

export function authorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  challenge: string;
}): string {
  const url = new URL(TELEGRAM_AUTHORIZE_URL);
  url.searchParams.set('client_id', input.clientId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', TELEGRAM_SCOPES);
  url.searchParams.set('state', input.state);
  url.searchParams.set('code_challenge', input.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

/**
 * Trades the code for tokens and returns the ID token, or `null` on any
 * failure. Nothing from the response is logged.
 */
export async function exchangeCode(input: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  verifier: string;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  const doFetch = input.fetchImpl ?? fetch;
  const basic = Buffer.from(`${input.clientId}:${input.clientSecret}`).toString('base64');
  try {
    const response = await doFetch(TELEGRAM_TOKEN_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: `Basic ${basic}`,
        accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: input.code,
        redirect_uri: input.redirectUri,
        client_id: input.clientId,
        code_verifier: input.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { id_token?: unknown };
    return typeof body.id_token === 'string' && body.id_token.length < 8192 ? body.id_token : null;
  } catch {
    return null;
  }
}

let keys: JWTVerifyGetKey | null = null;

/** Telegram's signing keys, fetched once and cached (jose refreshes on a new key id). */
export function telegramKeys(): JWTVerifyGetKey {
  keys ??= createRemoteJWKSet(new URL(TELEGRAM_JWKS_URL), {
    timeoutDuration: 5_000,
    cooldownDuration: 30_000,
  });
  return keys;
}

export interface TelegramIdentity {
  /** The numeric Telegram user id, as digits (it can exceed 2^53 one day). */
  telegramId: string;
  /** The name Telegram reports, cleaned; null when it has none. */
  name: string | null;
}

/** Visible text only: no control or format characters, single spaces, at most 128. */
function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 128)
    .trim();
  return cleaned || null;
}

/**
 * Checks the ID token: signature against Telegram's keys, issuer, audience
 * (our bot id), expiry and issue time (at most ten minutes old). Returns the
 * identity, or `null` when anything is off.
 */
export async function verifyIdToken(
  idToken: string,
  clientId: string,
  getKey: JWTVerifyGetKey = telegramKeys(),
  now: Date = new Date(),
): Promise<TelegramIdentity | null> {
  try {
    const { payload } = await jwtVerify(idToken, getKey, {
      issuer: TELEGRAM_ISSUER,
      audience: clientId,
      algorithms: ALGORITHMS,
      clockTolerance: 30,
      maxTokenAge: '10m',
      currentDate: now,
    });
    const rawId = payload.id;
    const telegramId =
      typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId > 0
        ? String(rawId)
        : typeof rawId === 'string' && /^[1-9]\d{0,19}$/.test(rawId)
          ? rawId
          : null;
    if (!telegramId) return null;
    const given = cleanName(payload.given_name);
    const family = cleanName(payload.family_name);
    const name = cleanName(payload.name) ?? cleanName([given, family].filter(Boolean).join(' '));
    return { telegramId, name };
  } catch {
    return null;
  }
}
