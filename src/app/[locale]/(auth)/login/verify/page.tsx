import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { SecondStepForm } from '@/components/auth/second-step-form';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { getAuthState } from '@/lib/auth/session';
import { safeNextPath } from '@/lib/security/redirect';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'settings.twoStep' });
  return pageMetadata({
    locale,
    path: '/login/verify',
    title: t('verifyMetaTitle'),
    noIndex: true,
  });
}

/** Two-step sign-in, second step. Only for a session that still owes it. */
export default async function VerifyPage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await resolveLocaleParam(params);
  const query = await searchParams;
  const next = safeNextPath(query.next, '') || undefined;
  const state = await getAuthState();
  if (!state) redirect(getPathname({ href: '/login', locale }));
  if (!state.needsSecondStep) redirect(next ?? getPathname({ href: '/dashboard', locale }));

  const t = await getTranslations({ locale, namespace: 'settings.twoStep' });
  return (
    <>
      <h1 className="m-0 font-serif text-[clamp(44px,5vw,52px)] leading-none font-normal">
        {t('verifyTitle')}
      </h1>
      <p className="m-0 text-[15px] leading-[1.6] text-ink-soft">{t('verifyBody')}</p>
      <SecondStepForm next={next} />
    </>
  );
}
