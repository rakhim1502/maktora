import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { TelegramSignIn } from '@/components/auth/telegram-phone-flow';
import { AuthLegalNote } from '@/components/auth/auth-tabs';
import { routes } from '@/config/routes';
import { getPathname, Link } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { isTelegramLoginEnabled } from '@/lib/env';
import { safeNextPath } from '@/lib/security/redirect';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'auth.telegram' });
  return pageMetadata({ locale, path: routes.loginTelegram, title: t('metaTitle'), noIndex: true });
}

/**
 * "Telegram orqali kirish": phone number → the Maktora bot confirms it and
 * sends a code → the code here. Signs in, or makes the account on first use.
 */
export default async function TelegramLoginPage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await resolveLocaleParam(params);
  if (!isTelegramLoginEnabled()) redirect(getPathname({ href: routes.login, locale }));
  const query = await searchParams;
  const next = safeNextPath(query.next, '') || undefined;
  const t = await getTranslations({ locale, namespace: 'auth.telegram' });
  return (
    <>
      <h1 className="m-0 font-serif text-[clamp(40px,5vw,52px)] leading-none font-normal">
        {t('title')}
      </h1>
      <p className="m-0 text-[15px] leading-[1.6] text-ink-soft">{t('lead')}</p>
      <TelegramSignIn next={next} />
      <Link
        href={next ? { pathname: routes.login, query: { next } } : routes.login}
        className="inline-flex min-h-11 items-center self-start text-[14px] text-ink-muted underline underline-offset-2 hover:text-ink"
      >
        {t('otherWays')}
      </Link>
      <AuthLegalNote />
    </>
  );
}
