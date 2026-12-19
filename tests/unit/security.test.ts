// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { emailHash, pseudonymize, safeEqual, sha256Hex } from '@/lib/security/hash';
import { safeNextPath } from '@/lib/security/redirect';
import {
  decryptToken,
  encryptToken,
  generateToken,
  hashToken,
  hashTokenForQuery,
  isWellFormedToken,
  parseEncryptionKey,
  TokenKeyError,
} from '@/lib/security/tokens';
import { decodeWebhookSecret, signWebhook, verifyWebhook } from '@/lib/security/webhooks';

describe('share tokens', () => {
  it('are 256-bit, URL-safe and unique', () => {
    const tokens = new Set(Array.from({ length: 2000 }, generateToken));
    expect(tokens.size).toBe(2000);
    for (const token of [...tokens].slice(0, 50)) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    }
  });

  it('are shape-checked before any lookup', () => {
    expect(isWellFormedToken(generateToken())).toBe(true);
    for (const bad of [
      '',
      'short',
      'a'.repeat(44),
      `${'a'.repeat(42)}=`,
      `${'a'.repeat(42)}/`,
      null,
      42,
    ]) {
      expect(isWellFormedToken(bad)).toBe(false);
    }
  });

  it('are looked up by a deterministic SHA-256 hash', () => {
    const token = generateToken();
    expect(hashToken(token)).toHaveLength(32);
    expect(hashToken(token).equals(hashToken(token))).toBe(true);
    expect(hashToken(token).equals(hashToken(generateToken()))).toBe(false);
    expect(hashTokenForQuery(token)).toMatch(/^\\x[0-9a-f]{64}$/);
  });
});

describe('token encryption', () => {
  const key = randomBytes(32);
  const letterId = '7f1c0a8e-8a7d-4c35-9c55-1f3b2b9e0c11';

  it('round-trips and never contains the token in clear', () => {
    const token = generateToken();
    const sealed = encryptToken(token, key, letterId);
    expect(sealed).toMatch(/^v1\./);
    expect(sealed).not.toContain(token);
    expect(decryptToken(sealed, key, letterId)).toBe(token);
    // A fresh IV every time.
    expect(encryptToken(token, key, letterId)).not.toBe(sealed);
  });

  it('refuses another letter, another key, or any tampering', () => {
    const sealed = encryptToken(generateToken(), key, letterId);
    expect(decryptToken(sealed, key, 'another-letter')).toBeNull();
    expect(decryptToken(sealed, randomBytes(32), letterId)).toBeNull();
    const [v, iv, body] = sealed.split('.');
    const flipped = Buffer.from(body!, 'base64url');
    flipped[0] = flipped[0]! ^ 1;
    expect(decryptToken(`${v}.${iv}.${flipped.toString('base64url')}`, key, letterId)).toBeNull();
    expect(decryptToken('v2.x.y', key, letterId)).toBeNull();
    expect(decryptToken('garbage', key, letterId)).toBeNull();
  });

  it('accepts only a 32-byte key', () => {
    expect(parseEncryptionKey(randomBytes(32).toString('base64'))).toHaveLength(32);
    expect(() => parseEncryptionKey(undefined)).toThrow(TokenKeyError);
    expect(() => parseEncryptionKey(randomBytes(16).toString('base64'))).toThrow(TokenKeyError);
  });
});

describe('safeNextPath (open-redirect protection)', () => {
  it.each([
    ['/dashboard', '/dashboard'],
    ['/en/create?template=nokturn', '/en/create?template=nokturn'],
    ['/letters/drafts#top', '/letters/drafts#top'],
    // Percent-encoded CR/LF stays encoded in the Location header: harmless.
    ['/%0d%0aSet-Cookie:x', '/%0d%0aSet-Cookie:x'],
  ])('keeps same-site path %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    '/\nevil',
    '/\tevil',
    'dashboard',
    '',
    `/${'a'.repeat(600)}`,
    null,
    ['/dashboard'],
  ])('rejects %s', (input) => {
    expect(safeNextPath(input, '/fallback')).toBe('/fallback');
  });
});

describe('hashing helpers', () => {
  it('hash emails case- and space-insensitively', () => {
    expect(emailHash(' Amir@Example.com ')).toBe(sha256Hex('amir@example.com'));
    expect(emailHash('amir@example.com')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('pseudonymise with domain separation', () => {
    const a = pseudonymize('secret', 'rate-limit:sign-in', '203.0.113.7');
    expect(a).toBe(pseudonymize('secret', 'rate-limit:sign-in', '203.0.113.7'));
    expect(a).not.toBe(pseudonymize('secret', 'rate-limit:register', '203.0.113.7'));
    expect(a).not.toBe(pseudonymize('other', 'rate-limit:sign-in', '203.0.113.7'));
    expect(a).not.toContain('203');
  });

  it('compare in constant time', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('webhook signatures', () => {
  const secret = `v1,whsec_${randomBytes(32).toString('base64')}`;
  const key = decodeWebhookSecret(secret);
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const body = '{"hello":"world"}';
  const signed = (k = key, id = 'msg_1', t = ts, b = body) => `v1,${signWebhook(k, id, t, b)}`;

  it('accepts a correctly signed, fresh delivery', () => {
    expect(
      verifyWebhook(key, { id: 'msg_1', timestamp: ts, signature: signed(), body }, { now }),
    ).toBe(true);
    // Several signatures (key rotation): any match is enough.
    expect(
      verifyWebhook(
        key,
        { id: 'msg_1', timestamp: ts, signature: `v1,AAAA ${signed()}`, body },
        { now },
      ),
    ).toBe(true);
  });

  it('rejects a changed body, id or key', () => {
    expect(
      verifyWebhook(key, { id: 'msg_1', timestamp: ts, signature: signed(), body: '{}' }, { now }),
    ).toBe(false);
    expect(
      verifyWebhook(key, { id: 'msg_2', timestamp: ts, signature: signed(), body }, { now }),
    ).toBe(false);
    expect(
      verifyWebhook(
        key,
        { id: 'msg_1', timestamp: ts, signature: signed(randomBytes(32)), body },
        { now },
      ),
    ).toBe(false);
  });

  it('rejects replays and missing headers', () => {
    const old = String(now / 1000 - 301);
    expect(
      verifyWebhook(
        key,
        { id: 'msg_1', timestamp: old, signature: signed(key, 'msg_1', old), body },
        { now },
      ),
    ).toBe(false);
    expect(
      verifyWebhook(key, { id: null, timestamp: ts, signature: signed(), body }, { now }),
    ).toBe(false);
    expect(verifyWebhook(key, { id: 'msg_1', timestamp: ts, signature: null, body }, { now })).toBe(
      false,
    );
    expect(
      verifyWebhook(key, { id: 'msg_1', timestamp: 'soon', signature: signed(), body }, { now }),
    ).toBe(false);
  });

  it('decodes the secret in any of its usual forms', () => {
    const raw = randomBytes(24).toString('base64');
    expect(decodeWebhookSecret(`v1,whsec_${raw}`).equals(decodeWebhookSecret(raw))).toBe(true);
    expect(decodeWebhookSecret(`whsec_${raw}`).equals(decodeWebhookSecret(raw))).toBe(true);
    expect(() => decodeWebhookSecret('')).toThrow();
  });
});

describe('protected paths', () => {
  it('cover the desk and studio, never the recipient letter', async () => {
    const { isProtectedPath } = await import('@/features/auth/routes');
    for (const path of [
      '/dashboard',
      '/create',
      '/create/abc/3',
      '/letters',
      '/letters/drafts',
      '/settings/account',
    ]) {
      expect(isProtectedPath(path), path).toBe(true);
    }
    for (const path of [
      '/',
      '/letter/abc',
      '/letter/sample',
      '/lettersx',
      '/login',
      '/templates',
    ]) {
      expect(isProtectedPath(path), path).toBe(false);
    }
  });
});
