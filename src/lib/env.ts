import { z } from 'zod';

/**
 * Environment access with validation.
 *
 * Variables are validated lazily, per feature, so that (for example) the
 * marketing site can render before email is configured, while any code path
 * that *needs* a variable fails loudly with an actionable message instead of
 * misbehaving silently.
 *
 * NEXT_PUBLIC_* values must be referenced literally (process.env.NEXT_PUBLIC_X)
 * so Next.js can inline them into the browser bundle.
 */

const nonEmpty = (name: string) =>
  z
    .string({ error: `${name} is not set` })
    .trim()
    .min(1, { error: `${name} is empty` });

const publicSchema = z.object({
  NEXT_PUBLIC_APP_URL: z
    .url({ error: 'NEXT_PUBLIC_APP_URL must be an absolute URL' })
    .transform((url) => url.replace(/\/+$/, '')),
});

const supabasePublicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ error: 'NEXT_PUBLIC_SUPABASE_URL must be a URL' }),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonEmpty('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
});

const supabaseAdminSchema = supabasePublicSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: nonEmpty('SUPABASE_SERVICE_ROLE_KEY'),
});

const emailSchema = z.object({
  RESEND_API_KEY: z.string().trim().optional(),
  EMAIL_FROM: z.string().trim().optional(),
});

export class EnvError extends Error {
  constructor(scope: string, issues: string[]) {
    super(
      `[env] ${scope} is not configured: ${issues.join('; ')}. ` +
        'See .env.example and README → "Environment".',
    );
    this.name = 'EnvError';
  }
}

function parse<T extends z.ZodType>(scope: string, schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new EnvError(
      scope,
      result.error.issues.map((issue) => issue.message),
    );
  }
  return result.data;
}

export function getPublicEnv() {
  return parse('App', publicSchema, {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
  });
}

export function getSupabasePublicEnv() {
  return parse('Supabase', supabasePublicSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}

/** True when the public Supabase variables are present and well-formed. */
export function isSupabaseConfigured(): boolean {
  return supabasePublicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  }).success;
}

/** Server-only. Never call from code that can run in the browser. */
export function getSupabaseAdminEnv() {
  if (typeof window !== 'undefined') {
    throw new Error('[env] The Supabase service-role key cannot be read in the browser.');
  }
  return parse('Supabase (server)', supabaseAdminSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
}

/** Email is optional: `configured: false` means use the dev fallback (nothing is sent). */
export function getEmailEnv() {
  const env = parse('Email', emailSchema, {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
  });
  return {
    ...env,
    configured: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
  };
}

/**
 * The atelier's public inbox for "Atelyega yozish" / "Atelye bilan gaplashish".
 * Returns `null` when unset or malformed: callers then omit the contact action
 * rather than render a link that goes nowhere.
 */
export function getContactEmail(): string | null {
  const result = z.email().safeParse(process.env.CONTACT_EMAIL?.trim());
  return result.success ? result.data : null;
}

/**
 * Secret for the Supabase "Send Email Hook" (Standard Webhooks, `v1,whsec_…`).
 * Returns null when unset: the hook endpoint then refuses every request.
 */
export function getEmailHookSecret(): string | null {
  const value = process.env.SEND_EMAIL_HOOK_SECRET?.trim();
  return value ? value : null;
}

export type OAuthProvider = 'google' | 'apple';

/**
 * Social sign-in providers to offer (A7). A provider is listed only when it is
 * switched on here AND configured in Supabase Auth, so no button leads nowhere.
 */
export function getEnabledOAuthProviders(): OAuthProvider[] {
  const providers: OAuthProvider[] = [];
  if (process.env.AUTH_GOOGLE_ENABLED === 'true') providers.push('google');
  if (process.env.AUTH_APPLE_ENABLED === 'true') providers.push('apple');
  return providers;
}

/**
 * "Telegram orqali davom etish": the OpenID Connect client BotFather issues
 * under the bot's Login Widget settings. Server-only (the secret). `null`
 * hides the button, so it never leads nowhere.
 */
export function getTelegramLoginConfig(): { clientId: string; clientSecret: string } | null {
  if (typeof window !== 'undefined') return null;
  const clientId = process.env.TELEGRAM_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.TELEGRAM_CLIENT_SECRET?.trim() ?? '';
  if (!/^\d{1,20}$/.test(clientId) || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isTelegramLoginEnabled(): boolean {
  return getTelegramLoginConfig() !== null && isSupabaseConfigured();
}

/**
 * The same bot, for notifications through the Bot API. `username` (without
 * "@") makes the "open the bot" link in the settings. Server-only.
 */
export function getTelegramBotConfig(): { token: string; username: string | null } | null {
  if (typeof window !== 'undefined') return null;
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  if (!/^\d+:[\w-]{20,}$/.test(token)) return null;
  const username = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') ?? '';
  return { token, username: /^\w{5,32}$/.test(username) ? username : null };
}

/**
 * A test site (MAKTORA_TEST_SITE=true), e.g. on *.vercel.app with the dev
 * project's keys: closed to search engines, may run without email. Never set
 * on the real launch (docs/DEPLOYMENT.md).
 */
export function isTestSite(): boolean {
  return process.env.MAKTORA_TEST_SITE?.trim() === 'true';
}

/** Dev-only routes (component gallery). Off in production unless explicitly enabled. */
export function areDevRoutesEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.ENABLE_DEV_ROUTES === 'true';
}

/**
 * Key that encrypts stored share tokens (32 bytes, base64). Server only.
 * Returns null when unset; sealing a letter then reports that it is not
 * configured rather than creating a link the owner could never copy again.
 */
export function getTokenEncryptionKey(): string | null {
  if (typeof window !== 'undefined') {
    throw new Error('[env] TOKEN_ENCRYPTION_KEY cannot be read in the browser.');
  }
  const value = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  return value ? value : null;
}

/**
 * Secret (32+ bytes) that signs the "letter unlocked" cookie set after a
 * correct password or answer. Server only. Null when unset or too short: a
 * locked letter then cannot be unlocked, and the recipient is told the letter
 * is temporarily unavailable rather than offered a lock that cannot work.
 */
export function getUnlockCookieSecret(): string | null {
  if (typeof window !== 'undefined') {
    throw new Error('[env] UNLOCK_COOKIE_SECRET cannot be read in the browser.');
  }
  const value = process.env.UNLOCK_COOKIE_SECRET?.trim();
  return value && value.length >= 32 ? value : null;
}

/** Secret that scheduled jobs (/api/cron/*) must present. Null: the jobs refuse every call. */
export function getCronSecret(): string | null {
  const value = process.env.CRON_SECRET?.trim();
  return value && value.length >= 16 ? value : null;
}
