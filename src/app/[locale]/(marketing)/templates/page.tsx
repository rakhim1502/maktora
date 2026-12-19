import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Envelope } from '@/components/envelope';
import { Eyebrow, richText } from '@/components/marketing/primitives';
import { TemplateCollection } from '@/components/marketing/template-collection';
import { QuietLink } from '@/components/ui/quiet-link';
import { routes, templateRoute } from '@/config/routes';
import { getFeaturedTemplate, type TemplateSlug } from '@/features/templates/catalog';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'templates' });
  return pageMetadata({
    locale,
    path: routes.templates,
    title: t('metaTitle'),
    description: t('metaDescription'),
  });
}

/** Collection (A3) — design-reference/Collection.dc.html. */
export default async function CollectionPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'templates' });
  const featured = getFeaturedTemplate();
  const slug = featured.slug as TemplateSlug;
  const name = t(`items.${slug}.name`);

  return (
    <>
      <header className="mx-auto flex max-w-[1280px] flex-wrap items-end justify-between gap-8 gutter pt-[clamp(56px,7vw,88px)] pb-14">
        <div className="flex flex-col gap-5">
          <Eyebrow>{t('eyebrow')}</Eyebrow>
          <h1 className="m-0 font-serif text-[clamp(52px,6.4vw,96px)] leading-[0.95] font-normal tracking-[-0.01em]">
            {t.rich('title', richText())}
          </h1>
        </div>
        <p className="m-0 max-w-[400px] text-[16px] leading-[1.7] text-ink-muted">{t('intro')}</p>
      </header>

      <section aria-labelledby="featured-title" className="mx-auto max-w-[1280px] gutter">
        <div className="on-dark grid grid-cols-[repeat(auto-fit,minmax(min(440px,100%),1fr))] bg-burgundy grain text-ivory">
          {/*
            Picture slot ("zig‘ir mato ustidagi lentali «Oq ahd» konverti"): until
            brand photography exists, the template's own envelope stands in.
          */}
          <div className="flex min-h-[clamp(280px,32vw,420px)] items-center justify-center bg-burgundy-hover p-10">
            <div className="w-[min(380px,80%)] drop-shadow-[0_26px_30px_rgb(0_0_0/0.35)] tablet:-rotate-4">
              <Envelope
                paper={featured.theme.paper}
                liner={featured.theme.liner}
                sealColor={featured.theme.seal}
                monogram={featured.theme.monogram}
                label={null}
              />
            </div>
          </div>
          <div className="flex flex-col justify-center gap-[22px] p-[clamp(32px,4vw,64px)]">
            <Eyebrow tone="burgundy">{t('featuredEyebrow')}</Eyebrow>
            <h2
              id="featured-title"
              className="m-0 font-serif text-[clamp(44px,4.4vw,56px)] leading-none font-normal"
            >
              {name}
            </h2>
            <p className="m-0 max-w-[420px] font-serif text-[clamp(19px,1.8vw,22px)] leading-[1.45] text-ivory/90 italic">
              {t(`items.${slug}.feature`)}
            </p>
            <QuietLink href={templateRoute(slug)} arrow onDark className="self-start">
              {t('featuredView', { name })}
            </QuietLink>
          </div>
        </div>
      </section>

      <TemplateCollection />
    </>
  );
}
