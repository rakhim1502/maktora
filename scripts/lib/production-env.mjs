/**
 * What a production deployment must have before it goes live. Pure: takes an
 * environment object, returns problems by variable NAME only, never a value.
 *
 * Used by scripts/check-deploy.mjs (run in Vercel's production build) and by
 * tests/unit/production-env.test.ts.
 *
 * MAKTORA_TEST_SITE=true marks a test site (for example on *.vercel.app with
 * the dev project's keys): email may be missing, and the site is closed to
 * search engines (src/app/robots.ts, next.config.ts). Everything else is
 * still enforced. The real launch must not have it (docs/DEPLOYMENT.md).
 */

/** True when this deployment is a test site, not the real product. */
export function isTestSite(env) {
  return env.MAKTORA_TEST_SITE?.trim() === 'true';
}

const isHttpsUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
};

const base64Bytes = (value) => Buffer.from(value ?? '', 'base64').length;

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function checkProductionEnv(env) {
  const errors = [];
  const warnings = [];
  const get = (name) => env[name]?.trim() ?? '';
  const required = (name, why) => {
    if (!get(name)) errors.push(`${name} is not set (${why}).`);
    return Boolean(get(name));
  };

  // App
  const appUrl = get('NEXT_PUBLIC_APP_URL');
  if (!appUrl) errors.push('NEXT_PUBLIC_APP_URL is not set (links, QR codes, emails).');
  else if (!isHttpsUrl(appUrl))
    errors.push('NEXT_PUBLIC_APP_URL must be the public https address, not localhost.');
  else if (appUrl.endsWith('/')) errors.push('NEXT_PUBLIC_APP_URL must not end with a slash.');

  // Supabase
  const supabaseUrl = get('NEXT_PUBLIC_SUPABASE_URL');
  if (!supabaseUrl) errors.push('NEXT_PUBLIC_SUPABASE_URL is not set.');
  else if (!isHttpsUrl(supabaseUrl)) errors.push('NEXT_PUBLIC_SUPABASE_URL must be an https URL.');
  required('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'the public Supabase key');
  required('SUPABASE_SERVICE_ROLE_KEY', 'the server-only Supabase key');
  if (
    get('SUPABASE_SERVICE_ROLE_KEY') &&
    get('SUPABASE_SERVICE_ROLE_KEY') === get('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  ) {
    errors.push(
      'SUPABASE_SERVICE_ROLE_KEY equals the public key: copy the service_role (secret) key.',
    );
  }

  // No secret may reach the browser bundle.
  const serviceKey = get('SUPABASE_SERVICE_ROLE_KEY');
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('NEXT_PUBLIC_')) continue;
    if (/SERVICE|SECRET|PASSWORD|PRIVATE|RESEND|TOKEN/u.test(name)) {
      errors.push(
        `${name} looks like a secret but is public (NEXT_PUBLIC_ goes into the browser).`,
      );
    } else if (serviceKey && value?.trim() === serviceKey) {
      errors.push(`${name} holds the service-role key; it would be sent to every browser.`);
    }
  }

  // Secrets of this app
  if (
    required('TOKEN_ENCRYPTION_KEY', 'sealing letters') &&
    base64Bytes(get('TOKEN_ENCRYPTION_KEY')) !== 32
  ) {
    errors.push('TOKEN_ENCRYPTION_KEY must be 32 random bytes, base64-encoded.');
  }
  if (
    required('UNLOCK_COOKIE_SECRET', 'letters with a lock') &&
    get('UNLOCK_COOKIE_SECRET').length < 32
  ) {
    errors.push('UNLOCK_COOKIE_SECRET must be at least 32 characters.');
  }
  if (required('CRON_SECRET', 'scheduled emails and retention') && get('CRON_SECRET').length < 32) {
    errors.push('CRON_SECRET must be at least 32 characters.');
  }
  const secrets = ['TOKEN_ENCRYPTION_KEY', 'UNLOCK_COOKIE_SECRET', 'CRON_SECRET'].filter((name) =>
    get(name),
  );
  for (let i = 0; i < secrets.length; i++) {
    for (let j = i + 1; j < secrets.length; j++) {
      if (get(secrets[i]) === get(secrets[j]))
        errors.push(`${secrets[i]} and ${secrets[j]} must be different values.`);
    }
  }

  // Email: production never pretends to send. A test site may go without it.
  const testSite = isTestSite(env);
  if (testSite) {
    warnings.push(
      'MAKTORA_TEST_SITE is on: a test site, closed to search engines. Remove it for the real launch.',
    );
    if (!get('RESEND_API_KEY') || !get('EMAIL_FROM')) {
      warnings.push('No email provider: this test site sends no emails (sign-up needs one).');
    }
  } else if (
    required('RESEND_API_KEY', 'every email Maktora sends') &&
    !get('RESEND_API_KEY').startsWith('re_')
  ) {
    errors.push('RESEND_API_KEY does not look like a Resend key (re_…).');
  }
  if (
    !testSite &&
    required('EMAIL_FROM', 'the sender of every email') &&
    !/@[^@\s>]+\.[^@\s>]+/u.test(get('EMAIL_FROM'))
  ) {
    errors.push(
      'EMAIL_FROM must contain an address on your verified domain, e.g. "Maktora <letters@your-domain>".',
    );
  }
  if (!testSite && !get('SEND_EMAIL_HOOK_SECRET')) {
    warnings.push(
      'SEND_EMAIL_HOOK_SECRET is not set: account emails come from Supabase (English only), not Maktora.',
    );
  }

  // Telegram (optional): sign-in needs both client values; notifications the bot token.
  const tgId = get('TELEGRAM_CLIENT_ID');
  const tgSecret = get('TELEGRAM_CLIENT_SECRET');
  const tgToken = get('TELEGRAM_BOT_TOKEN');
  if (tgId || tgSecret) {
    if (!tgId || !tgSecret) {
      errors.push(
        'TELEGRAM_CLIENT_ID and TELEGRAM_CLIENT_SECRET go together (BotFather → Login Widget).',
      );
    } else if (!/^\d{1,20}$/u.test(tgId)) {
      errors.push('TELEGRAM_CLIENT_ID must be the bot id (digits only).');
    }
    if (!tgToken) {
      warnings.push(
        'TELEGRAM_BOT_TOKEN is not set: people who sign in with Telegram get no notifications.',
      );
    }
  }
  if (tgToken) {
    if (!/^\d+:[\w-]{20,}$/u.test(tgToken)) {
      errors.push('TELEGRAM_BOT_TOKEN does not look like a bot token (123456:ABC…).');
    } else if (tgId && tgToken.split(':')[0] !== tgId) {
      errors.push('TELEGRAM_BOT_TOKEN and TELEGRAM_CLIENT_ID belong to different bots.');
    }
    if (!get('TELEGRAM_BOT_USERNAME')) {
      warnings.push('TELEGRAM_BOT_USERNAME is not set: the settings cannot link to the bot.');
    }
  }

  // Development switches
  if (get('ENABLE_DEV_ROUTES') === 'true')
    errors.push('ENABLE_DEV_ROUTES must not be true in production.');

  if (!get('CONTACT_EMAIL'))
    warnings.push('CONTACT_EMAIL is not set: the atelier contact links stay hidden.');

  return { errors, warnings };
}
