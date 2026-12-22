import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LegalPage } from '@/components/marketing/legal-page';
import { routes } from '@/config/routes';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { pageMetadata } from '@/lib/seo/page-metadata';

const COMMITMENTS = [
  'private',
  'neverRead',
  'recipients',
  'noTracking',
  'telegram',
  'control',
] as const;

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'legal.privacy' });
  return pageMetadata({
    locale,
    path: routes.privacy,
    title: t('metaTitle'),
    description: t('lead'),
  });
}

export default async function PrivacyPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'legal' });

  return (
    <LegalPage eyebrow={t('eyebrow')} title={t('privacy.title')} lead={t('privacy.lead')}>
      <section aria-labelledby="commitments" className="flex flex-col gap-4">
        <h2 id="commitments" className="m-0 font-serif text-[32px] font-normal">
          {t('privacy.commitmentsTitle')}
        </h2>
        <ol className="m-0 flex list-none flex-col border-t border-ink p-0">
          {COMMITMENTS.map((key, index) => (
            <li
              key={key}
              className="flex gap-5 border-b border-ink/16 py-5 text-[16px] leading-[1.7]"
            >
              <span aria-hidden className="w-6 shrink-0 font-serif text-[20px] text-gold-ink">
                {['i', 'ii', 'iii', 'iv', 'v', 'vi'][index]}
              </span>
              <span>{t(`privacy.commitments.${key}`)}</span>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="full-policy" className="flex flex-col gap-3 bg-panel p-7">
        <h2 id="full-policy" className="m-0 text-[16px] font-semibold">
          {t('privacy.pendingTitle')}
        </h2>
        <p className="m-0 text-[15px] leading-[1.7] text-ink-soft">{t('privacy.pendingBody')}</p>
      </section>
    </LegalPage>
  );
}
