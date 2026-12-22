import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Wordmark } from '@/components/brand/wordmark';
import { MiniAppLauncher } from '@/components/auth/mini-app-launcher';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { getPublicEnv, isTelegramLoginEnabled } from '@/lib/env';
import { safeNextPath } from '@/lib/security/redirect';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'miniApp' });
  return pageMetadata({ locale, path: '/tg', title: t('metaTitle'), noIndex: true });
}

/**
 * The Telegram Mini App's entry: the bot's "Maktora" button and the buttons
 * in its messages open this page inside Telegram. It signs the person in from
 * Telegram's signed launch data, then goes on to `next` (the desk by default).
 */
export default async function MiniAppPage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await resolveLocaleParam(params);
  const query = await searchParams;
  const next = safeNextPath(query.next, '') || undefined;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 gutter py-12 text-center">
      <h1 className="sr-only">Maktora</h1>
      <Wordmark className="text-[40px]" />
      <MiniAppLauncher
        next={next}
        enabled={isTelegramLoginEnabled()}
        siteUrl={getPublicEnv().NEXT_PUBLIC_APP_URL}
      />
    </main>
  );
}
