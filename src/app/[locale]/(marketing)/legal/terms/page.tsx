import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LegalPage } from '@/components/marketing/legal-page';
import { QuietLink } from '@/components/ui/quiet-link';
import { routes } from '@/config/routes';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'legal.terms' });
  return pageMetadata({
    locale,
    path: routes.terms,
    title: t('metaTitle'),
    description: t('lead'),
  });
}

export default async function TermsPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'legal' });

  return (
    <LegalPage eyebrow={t('eyebrow')} title={t('terms.title')} lead={t('terms.lead')}>
      <QuietLink href={routes.privacy} arrow className="self-start">
        {t('terms.privacyLink')}
      </QuietLink>
    </LegalPage>
  );
}
