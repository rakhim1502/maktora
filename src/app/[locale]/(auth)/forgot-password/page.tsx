import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ForgotPasswordForm } from '@/components/auth/account-forms';
import { QuietLink } from '@/components/ui/quiet-link';
import { routes } from '@/config/routes';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'auth' });
  return pageMetadata({
    locale,
    path: routes.forgotPassword,
    title: t('forgotMetaTitle'),
    noIndex: true,
  });
}

/** Password reset request — built from the A7 layout (undesigned state, audit §2.6). */
export default async function ForgotPasswordPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'auth' });
  return (
    <>
      <h1 className="m-0 font-serif text-[clamp(44px,5vw,52px)] leading-none font-normal">
        {t('forgotTitle')}
      </h1>
      <p className="m-0 text-[15px] leading-[1.6] text-ink-muted">{t('forgotBody')}</p>
      <ForgotPasswordForm />
      <QuietLink href={routes.login} className="self-start">
        <span aria-hidden>←&nbsp;&nbsp;</span>
        {t('backToSignIn')}
      </QuietLink>
    </>
  );
}
