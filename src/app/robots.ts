import type { MetadataRoute } from 'next';
import { getPublicEnv, isTestSite } from '@/lib/env';

/**
 * Search engines may read the public site, never anything private: letter
 * links (which also send `X-Robots-Tag: noindex`), the studio, the desk,
 * settings, the API and the development fixtures. Each private path is listed
 * with and without the `/en` prefix.
 */
const PRIVATE = [
  '/letter/',
  '/create',
  '/dashboard',
  '/letters',
  '/settings',
  '/login/verify',
  '/dev/',
];

export default function robots(): MetadataRoute.Robots {
  // A test site is closed to search engines altogether.
  if (isTestSite()) return { rules: { userAgent: '*', disallow: '/' } };
  const { NEXT_PUBLIC_APP_URL } = getPublicEnv();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', ...PRIVATE, ...PRIVATE.map((path) => `/en${path}`)],
    },
    sitemap: `${NEXT_PUBLIC_APP_URL}/sitemap.xml`,
  };
}
