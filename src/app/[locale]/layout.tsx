import type { Metadata, Viewport } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { preload } from 'react-dom';
import { SkipLink } from '@/components/layout/skip-link';
import { ToastProvider } from '@/components/ui/toast';
import { ClientMessages } from '@/i18n/client-messages';
import { routing } from '@/i18n/routing';
import { getPublicEnv } from '@/lib/env';
import { fontVariables } from '../fonts';
import '../globals.css';

type Params = Promise<{ locale: string }>;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'meta' });
  const { NEXT_PUBLIC_APP_URL } = getPublicEnv();

  return {
    metadataBase: new URL(NEXT_PUBLIC_APP_URL),
    title: { default: t('title'), template: t('titleTemplate') },
    description: t('description'),
    applicationName: 'Maktora',
    alternates: {
      languages: { uz: '/', en: '/en', 'x-default': '/' },
    },
    openGraph: {
      type: 'website',
      siteName: 'Maktora',
      title: t('title'),
      description: t('description'),
      locale: locale === 'uz' ? 'uz_UZ' : 'en_US',
    },
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export const viewport: Viewport = {
  themeColor: '#F5F0E7',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Params;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // The paper grain covers every page, so it is often the largest paint: fetch
  // it alongside the stylesheet instead of after it.
  preload('/textures/paper-grain.webp', { as: 'image', type: 'image/webp', fetchPriority: 'high' });

  return (
    <html lang={locale} className={fontVariables}>
      <body className="min-h-dvh bg-ivory grain text-ink">
        <ClientMessages group="shared">
          <ToastProvider>
            <SkipLink />
            {children}
          </ToastProvider>
        </ClientMessages>
      </body>
    </html>
  );
}
