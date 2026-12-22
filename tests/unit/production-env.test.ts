import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { checkProductionEnv, isTestSite } from '../../scripts/lib/production-env.mjs';

const secret = () => randomBytes(32).toString('base64');

/** A complete production environment made of throwaway values. */
function complete(): Record<string, string> {
  return {
    NEXT_PUBLIC_APP_URL: 'https://maktora.example',
    NEXT_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_public',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_server',
    TOKEN_ENCRYPTION_KEY: secret(),
    UNLOCK_COOKIE_SECRET: secret(),
    CRON_SECRET: secret(),
    RESEND_API_KEY: 're_throwaway',
    EMAIL_FROM: 'Maktora <letters@maktora.example>',
    SEND_EMAIL_HOOK_SECRET: 'v1,whsec_abc',
    CONTACT_EMAIL: 'atelier@maktora.example',
    ENABLE_DEV_ROUTES: 'false',
  };
}

describe('production settings check', () => {
  it('passes a complete environment', () => {
    expect(checkProductionEnv(complete())).toEqual({ errors: [], warnings: [] });
  });

  it('refuses a local address, a trailing slash and plain http', () => {
    for (const url of [
      'http://localhost:3000',
      'https://maktora.example/',
      'http://maktora.example',
    ]) {
      const { errors } = checkProductionEnv({ ...complete(), NEXT_PUBLIC_APP_URL: url });
      expect(errors.join(' ')).toContain('NEXT_PUBLIC_APP_URL');
    }
  });

  it('refuses missing or weak secrets, and the same value twice', () => {
    const shared = secret();
    const { errors } = checkProductionEnv({
      ...complete(),
      TOKEN_ENCRYPTION_KEY: 'c2hvcnQ=',
      UNLOCK_COOKIE_SECRET: shared,
      CRON_SECRET: shared,
      SUPABASE_SERVICE_ROLE_KEY: '',
    });
    const text = errors.join(' ');
    expect(text).toContain('TOKEN_ENCRYPTION_KEY must be 32 random bytes');
    expect(text).toContain('UNLOCK_COOKIE_SECRET and CRON_SECRET must be different');
    expect(text).toContain('SUPABASE_SERVICE_ROLE_KEY is not set');
  });

  it('refuses a secret that would reach the browser', () => {
    const env = complete();
    const { errors } = checkProductionEnv({
      ...env,
      NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: 'anything',
      NEXT_PUBLIC_ANALYTICS: env.SUPABASE_SERVICE_ROLE_KEY,
    });
    expect(errors).toHaveLength(2);
  });

  it('never claims email works without Resend, and never allows the dev routes', () => {
    const { errors } = checkProductionEnv({
      ...complete(),
      RESEND_API_KEY: '',
      EMAIL_FROM: 'Maktora',
      ENABLE_DEV_ROUTES: 'true',
    });
    expect(errors.join(' ')).toMatch(/RESEND_API_KEY.*EMAIL_FROM.*ENABLE_DEV_ROUTES/su);
  });

  it('only warns about the optional parts', () => {
    const { errors, warnings } = checkProductionEnv({
      ...complete(),
      SEND_EMAIL_HOOK_SECRET: '',
      CONTACT_EMAIL: '',
    });
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(2);
  });

  it('names variables, never their values', () => {
    const env = {
      ...complete(),
      TOKEN_ENCRYPTION_KEY: 'c2hvcnQ=',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    };
    const { errors, warnings } = checkProductionEnv(env);
    const text = [...errors, ...warnings].join(' ');
    for (const [name, value] of Object.entries(env)) {
      if (value.length > 8 && !['ENABLE_DEV_ROUTES'].includes(name))
        expect(text).not.toContain(value);
    }
  });

  it('a test site may go without email, says so, and keeps every other rule', () => {
    const env = {
      ...complete(),
      MAKTORA_TEST_SITE: 'true',
      RESEND_API_KEY: '',
      EMAIL_FROM: '',
      SEND_EMAIL_HOOK_SECRET: '',
    };
    expect(isTestSite(env)).toBe(true);
    const { errors, warnings } = checkProductionEnv(env);
    expect(errors).toEqual([]);
    expect(warnings.join(' ')).toContain('MAKTORA_TEST_SITE is on');
    expect(warnings.join(' ')).toContain('sends no emails');

    const weak = checkProductionEnv({ ...env, CRON_SECRET: 'short', ENABLE_DEV_ROUTES: 'true' });
    expect(weak.errors.join(' ')).toMatch(/CRON_SECRET.*ENABLE_DEV_ROUTES/su);
  });

  it('only the exact value "true" makes a test site', () => {
    for (const value of ['', 'false', 'yes', '1']) {
      expect(isTestSite({ MAKTORA_TEST_SITE: value })).toBe(false);
      const { errors } = checkProductionEnv({
        ...complete(),
        MAKTORA_TEST_SITE: value,
        RESEND_API_KEY: '',
      });
      expect(errors.join(' ')).toContain('RESEND_API_KEY');
    }
  });

  describe('Telegram', () => {
    const telegram = {
      TELEGRAM_BOT_TOKEN: '7123456789:AAH-throwaway_token_value_1234',
      TELEGRAM_BOT_USERNAME: 'maktora_bot',
    };

    it('is optional, and passes when complete', () => {
      expect(checkProductionEnv(complete()).errors).toEqual([]);
      const { errors, warnings } = checkProductionEnv({ ...complete(), ...telegram });
      expect(errors).toEqual([]);
      expect(warnings.join(' ')).not.toContain('TELEGRAM');
    });

    it('needs the token and the username together', () => {
      const token = checkProductionEnv({
        ...complete(),
        TELEGRAM_BOT_TOKEN: telegram.TELEGRAM_BOT_TOKEN,
      });
      expect(token.errors.join(' ')).toContain('TELEGRAM_BOT_USERNAME');
      const user = checkProductionEnv({ ...complete(), TELEGRAM_BOT_USERNAME: 'maktora_bot' });
      expect(user.errors.join(' ')).toContain('TELEGRAM_BOT_TOKEN');
    });

    it('checks the shape of both', () => {
      const shape = checkProductionEnv({ ...complete(), ...telegram, TELEGRAM_BOT_TOKEN: 'nope' });
      expect(shape.errors.join(' ')).toContain('TELEGRAM_BOT_TOKEN');
      const name = checkProductionEnv({ ...complete(), ...telegram, TELEGRAM_BOT_USERNAME: 'a b' });
      expect(name.errors.join(' ')).toContain('TELEGRAM_BOT_USERNAME');
      expect(
        checkProductionEnv({ ...complete(), ...telegram, TELEGRAM_BOT_USERNAME: '@maktora_bot' })
          .errors,
      ).toEqual([]);
    });

    it('says the old OpenID values can go', () => {
      const { errors, warnings } = checkProductionEnv({
        ...complete(),
        ...telegram,
        TELEGRAM_CLIENT_ID: '7123456789',
        TELEGRAM_CLIENT_SECRET: 'x',
      });
      expect(errors).toEqual([]);
      expect(warnings.join(' ')).toContain('no longer used');
    });

    it('refuses the bot token under a public name', () => {
      const { errors } = checkProductionEnv({
        ...complete(),
        NEXT_PUBLIC_TELEGRAM_BOT_TOKEN: telegram.TELEGRAM_BOT_TOKEN,
      });
      expect(errors.join(' ')).toContain('NEXT_PUBLIC_TELEGRAM_BOT_TOKEN');
    });
  });
});
