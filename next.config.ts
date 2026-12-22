import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * Baseline security headers for every response. The Content-Security-Policy
 * is set per request in src/proxy.ts (it needs a fresh nonce on dynamic pages).
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    // Microphone is needed by the studio voice recorder (Phase 4); nothing else.
    value: 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)',
  },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

/** A test site (MAKTORA_TEST_SITE=true) asks search engines not to index anything. */
const testSiteHeaders =
  process.env.MAKTORA_TEST_SITE?.trim() === 'true'
    ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }]
    : [];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [
      { source: '/:path*', headers: [...securityHeaders, ...testSiteHeaders] },
      {
        // No framing, for browsers that predate CSP frame-ancestors. The Mini
        // App entry (/tg) is the one exception: Telegram Web frames it (its
        // CSP names Telegram Web; see src/lib/security/csp.ts).
        source: '/:path((?!(?:en/)?tg$).*)',
        headers: [{ key: 'X-Frame-Options', value: 'DENY' }],
      },
      {
        // Recipient links carry a secret token in the path. Never leak it
        // through the Referer header, and never let it be indexed.
        source: '/:locale(en)?/letter/:token*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
