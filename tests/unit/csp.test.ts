import { describe, expect, it } from 'vitest';
import {
  buildCsp,
  createNonce,
  isMiniAppEntry,
  MINI_APP_FRAME_ANCESTORS,
  needsNonce,
} from '@/lib/security/csp';

const directive = (csp: string, name: string) =>
  csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

describe('Content-Security-Policy', () => {
  it('gives pages with people’s words a nonce, and static pages none', () => {
    for (const path of [
      '/letter/abc',
      '/create',
      '/create/x/letter',
      '/dashboard',
      '/letters',
      '/letters/x',
      '/settings/privacy',
      '/login/verify',
      '/dev/dashboard/all',
      '/admin',
      '/admin/users/x',
    ])
      expect(needsNonce(path), path).toBe(true);
    for (const path of ['/', '/pricing', '/templates/oq-ahd', '/login', '/letter', '/lettersx'])
      expect(needsNonce(path), path).toBe(false);
  });

  it('with a nonce, runs only scripts that carry it', () => {
    const csp = buildCsp({ nonce: 'abc123', supabaseUrl: 'https://p.supabase.co' });
    expect(directive(csp, 'script-src')).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('without one, allows inline scripts from this origin only', () => {
    const csp = buildCsp({ nonce: null });
    expect(directive(csp, 'script-src')).toBe("script-src 'self' 'unsafe-inline'");
  });

  it('opens the network only to this site and its Supabase project', () => {
    const csp = buildCsp({ nonce: null, supabaseUrl: 'https://p.supabase.co/' });
    expect(directive(csp, 'connect-src')).toBe(
      "connect-src 'self' https://p.supabase.co wss://p.supabase.co",
    );
    expect(directive(csp, 'img-src')).toContain('https://p.supabase.co');
    expect(directive(csp, 'media-src')).toContain('https://p.supabase.co');
    for (const d of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"])
      expect(csp).toContain(d);
  });

  it('lets only Telegram Web frame only the Mini App entry', () => {
    expect(isMiniAppEntry('/tg')).toBe(true);
    for (const path of ['/', '/dashboard', '/letter/abc', '/tg/x', '/login']) {
      expect(isMiniAppEntry(path)).toBe(false);
    }
    expect(needsNonce('/tg')).toBe(true);
    const framed = buildCsp({ nonce: 'n', frameAncestors: MINI_APP_FRAME_ANCESTORS });
    expect(directive(framed, 'frame-ancestors')).toBe(
      "frame-ancestors 'self' https://web.telegram.org",
    );
    expect(directive(framed, 'frame-src')).toBe("frame-src 'none'");
  });

  it('ignores a missing or non-https Supabase address', () => {
    for (const url of [null, '', 'not a url', 'http://evil.example', 'javascript:alert(1)']) {
      const csp = buildCsp({ nonce: null, supabaseUrl: url });
      expect(directive(csp, 'connect-src')).toBe("connect-src 'self'");
    }
  });

  it('lets next dev evaluate code, and only then', () => {
    expect(buildCsp({ nonce: 'n', dev: true })).toContain("'unsafe-eval'");
    expect(buildCsp({ nonce: 'n', dev: true })).not.toContain('upgrade-insecure-requests');
  });

  it('makes a fresh 128-bit nonce each time', () => {
    const a = createNonce();
    expect(Buffer.from(a, 'base64')).toHaveLength(16);
    expect(createNonce()).not.toBe(a);
  });
});
