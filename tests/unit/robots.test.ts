import { afterEach, describe, expect, it, vi } from 'vitest';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

describe('robots.txt and the sitemap', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('the real site lists its public pages and closes the private ones', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora.example');
    vi.stubEnv('MAKTORA_TEST_SITE', '');
    const rules = robots();
    expect(rules.sitemap).toBe('https://maktora.example/sitemap.xml');
    expect(JSON.stringify(rules.rules)).toContain('/letter/');
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain('https://maktora.example/pricing');
    expect(urls.some((url) => /letter|dashboard|create|settings/u.test(url))).toBe(false);
  });

  it('a test site is closed to search engines altogether', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://maktora-test.vercel.app');
    vi.stubEnv('MAKTORA_TEST_SITE', 'true');
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
    expect(sitemap()).toEqual([]);
  });
});
