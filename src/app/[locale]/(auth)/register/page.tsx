import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OAuthButtons, RegisterForm } from '@/components/auth/account-forms';
import { AuthLegalNote, AuthTabs } from '@/components/auth/auth-tabs';
import { InlineMessage } from '@/components/ui/inline-message';
import { routes } from '@/config/routes';
import { authPageContext, type AuthSearchParams } from '@/features/auth/server/page-context';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { getEnabledOAuthProviders, isTelegramLoginEnabled } from '@/lib/env';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'auth' });
  return pageMetadata({ locale, path: routes.register, title: t('registerMetaTitle') });
}

/** Create account (A7, "Hisob ochish" tab). */
export default async function RegisterPage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: AuthSearchParams;
}) {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'auth' });
  const { next, error } = await authPageContext(locale, searchParams);
  return (
    <>
      <AuthTabs active="register" next={next} />
      <h1 className="m-0 font-serif text-[clamp(44px,5vw,52px)] leading-none font-normal">
        {t('registerTitle')}
      </h1>
      {error ? <InlineMessage tone="error">{t(`errors.${error}`)}</InlineMessage> : null}
      <RegisterForm next={next} />
      <OAuthButtons
        providers={getEnabledOAuthProviders()}
        telegram={isTelegramLoginEnabled()}
        next={next}
      />
      <AuthLegalNote />
    </>
  );
}
