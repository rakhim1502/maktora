import type { MetadataRoute } from 'next';
import { routes, templateRoute } from '@/config/routes';
import { getActiveTemplates } from '@/features/templates/catalog';
import { getPublicEnv, isTestSite } from '@/lib/env';

/**
 * The public pages, in Uzbek (no prefix) with their English twins as
 * alternates. Nothing private: no letters, studio, desk or settings.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  if (isTestSite()) return [];
  const { NEXT_PUBLIC_APP_URL: base } = getPublicEnv();
  const paths = [
    routes.home,
    routes.templates,
    ...getActiveTemplates().map((template) => templateRoute(template.slug)),
    routes.howItWorks,
    routes.pricing,
    routes.faq,
    routes.privacy,
    routes.terms,
  ];
  const at = (prefix: string, path: string) => `${base}${prefix}${path === '/' ? '' : path}`;

  return paths.map((path) => ({
    url: at('', path),
    alternates: { languages: { uz: at('', path), en: at('/en', path) } },
  }));
}
