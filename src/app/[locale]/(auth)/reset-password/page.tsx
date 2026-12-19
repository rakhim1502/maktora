import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ResetPasswordForm } from '@/components/auth/account-forms';
import { ButtonLink } from '@/components/ui/button-link';
import { routes } from '@/config/routes';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { getCurrentUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'auth' });
  return pageMetadata({
    locale,
    path: routes.resetPassword,
    title: t('resetMetaTitle'),
    noIndex: true,
  });
}

/**
 * Choose a new password — reached through the emailed reset link, which the
 * confirm route turns into a short session. Built from the A7 layout
 * (undesigned state, audit §2.6). Without that session there is nothing to
 * reset, so the page offers a new link instead of a form that would fail.
 */
export default async function ResetPasswordPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'auth' });
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <h1 className="m-0 font-serif text-[clamp(40px,5vw,52px)] leading-none font-normal">
          {t('resetExpiredTitle')}
        </h1>
        <p className="m-0 text-[15px] leading-[1.6] text-ink-muted">{t('resetExpiredBody')}</p>
        <ButtonLink href={routes.forgotPassword} size="lg" className="self-start">
          {t('resetExpiredCta')}
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <h1 className="m-0 font-serif text-[clamp(44px,5vw,52px)] leading-none font-normal">
        {t('resetTitle')}
      </h1>
      <p className="m-0 text-[15px] leading-[1.6] text-ink-muted">{t('resetBody')}</p>
      <ResetPasswordForm />
    </>
  );
}
