// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  areDevRoutesEnabled,
  EnvError,
  getEmailEnv,
  getPublicEnv,
  getSupabaseAdminEnv,
  getSupabasePublicEnv,
  isSupabaseConfigured,
} from '@/lib/env';

const KEYS = [
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'ENABLE_DEV_ROUTES',
] as const;

beforeEach(() => {
  for (const key of KEYS) vi.stubEnv(key, '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('getPublicEnv', () => {
  it('normalises the app URL (no trailing slash)', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example/');
    expect(getPublicEnv().NEXT_PUBLIC_APP_URL).toBe('https://maktora.example');
  });

  it('rejects a non-URL', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'not a url');
    expect(() => getPublicEnv()).toThrow(EnvError);
  });
});

describe('Supabase env', () => {
  it('reports when Supabase is not configured, with an actionable error', () => {
    expect(isSupabaseConfigured()).toBe(false);
    expect(() => getSupabasePublicEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() => getSupabasePublicEnv()).toThrow(/\.env\.example/);
  });

  it('accepts a configured project', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'public-key');
    expect(isSupabaseConfigured()).toBe(true);
    expect(getSupabasePublicEnv().NEXT_PUBLIC_SUPABASE_URL).toBe('https://abc.supabase.co');
  });

  it('requires the service-role key for the admin client', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'public-key');
    expect(() => getSupabaseAdminEnv()).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'secret');
    expect(getSupabaseAdminEnv().SUPABASE_SERVICE_ROLE_KEY).toBe('secret');
  });

  it('refuses to read the service-role key in a browser context', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'public-key');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'secret');
    vi.stubGlobal('window', {});
    try {
      expect(() => getSupabaseAdminEnv()).toThrow(/browser/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('email env', () => {
  it('is "not configured" without a key, so nothing pretends to be sent', () => {
    expect(getEmailEnv().configured).toBe(false);
    vi.stubEnv('RESEND_API_KEY', 're_test');
    expect(getEmailEnv().configured).toBe(false); // sender still missing
    vi.stubEnv('EMAIL_FROM', 'Maktora <letters@example.com>');
    expect(getEmailEnv().configured).toBe(true);
  });
});

describe('dev routes', () => {
  it('are off in production unless explicitly enabled', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(areDevRoutesEnabled()).toBe(false);
    vi.stubEnv('ENABLE_DEV_ROUTES', 'true');
    expect(areDevRoutesEnabled()).toBe(true);
  });

  it('are on in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(areDevRoutesEnabled()).toBe(true);
  });
});
