import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FaqBrowser, type FaqTopic } from '@/components/marketing/faq-browser';
import { buttonClasses } from '@/components/ui/button-styles';
import { routes } from '@/config/routes';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { getContactEmail } from '@/lib/env';
import { pageMetadata } from '@/lib/seo/page-metadata';

/** Topic → question keys, in the design's order. Text lives in `faq.items`. */
const TOPICS = {
  writing: ['saveDraft', 'editSent', 'whatToAdd'],
  privacy: ['whoCanRead', 'forgotAnswer'],
  recipients: ['needAccount', 'motion'],
  billing: ['cancel'],
} as const;

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'faq' });
  return pageMetadata({
    locale,
    path: routes.faq,
    title: t('metaTitle'),
    description: t('metaDescription'),
  });
}

/** FAQ (A6) — design-reference/FAQ.dc.html. */
export default async function FaqPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'faq' });
  const contactEmail = getContactEmail();

  const topics: FaqTopic[] = Object.entries(TOPICS).map(([id, keys]) => ({
    id,
    title: t(`topics.${id as keyof typeof TOPICS}`),
    items: keys.map((key) => ({ id: key, q: t(`items.${key}.q`), a: t(`items.${key}.a`) })),
  }));

  return (
    <>
      <FaqBrowser topics={topics} canContact={contactEmail !== null} />

      {/* The band promises a reply, so it appears only when the atelier inbox is configured (CONTACT_EMAIL). */}
      {contactEmail ? (
        <section
          id="contact"
          className="on-dark scroll-mt-6 bg-ink grain gutter py-[clamp(72px,8vw,96px)] text-ivory"
        >
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-8">
            <div className="flex flex-col gap-3">
              <h2 className="m-0 font-serif text-[clamp(40px,4.4vw,52px)] leading-none font-normal">
                {t('contactTitle')}
              </h2>
              <p className="m-0 text-[16px] text-ivory/82">{t('contactBody')}</p>
            </div>
            <a href={`mailto:${contactEmail}`} className={buttonClasses({ size: 'lg' })}>
              {t('contactCta')}
            </a>
          </div>
        </section>
      ) : null}
    </>
  );
}
