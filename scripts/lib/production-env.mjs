/**
 * What a production deployment must have before it goes live. Pure: takes an
 * environment object, returns problems by variable NAME only, never a value.
 *
 * Used by scripts/check-deploy.mjs (run in Vercel's production build) and by
 * tests/unit/production-env.test.ts.
 */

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
    if (/SERVICE|SECRET|PASSWORD|PRIVATE|RESEND/u.test(name)) {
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

  // Email: production never pretends to send.
  if (
    required('RESEND_API_KEY', 'every email Maktora sends') &&
    !get('RESEND_API_KEY').startsWith('re_')
  ) {
    errors.push('RESEND_API_KEY does not look like a Resend key (re_…).');
  }
  if (
    required('EMAIL_FROM', 'the sender of every email') &&
    !/@[^@\s>]+\.[^@\s>]+/u.test(get('EMAIL_FROM'))
  ) {
    errors.push(
      'EMAIL_FROM must contain an address on your verified domain, e.g. "Maktora <letters@your-domain>".',
    );
  }
  if (!get('SEND_EMAIL_HOOK_SECRET')) {
    warnings.push(
      'SEND_EMAIL_HOOK_SECRET is not set: account emails come from Supabase (English only), not Maktora.',
    );
  }

  // Development switches
  if (get('ENABLE_DEV_ROUTES') === 'true')
    errors.push('ENABLE_DEV_ROUTES must not be true in production.');

  if (!get('CONTACT_EMAIL'))
    warnings.push('CONTACT_EMAIL is not set: the atelier contact links stay hidden.');

  return { errors, warnings };
}
