import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Eyebrow } from '@/components/marketing/primitives';
import { TemplateCard } from '@/components/marketing/template-card';
import {
  FavouriteButton,
  TemplatePreview,
  TemplateWaxProvider,
  WaxPicker,
} from '@/components/marketing/template-detail';
import { ButtonLink } from '@/components/ui/button-link';
import { QuietLink } from '@/components/ui/quiet-link';
import { ATELIER_LETTER_PRICE, formatPrice, MAX_PHOTOS_PER_LETTER } from '@/config/plans';
import { createWithTemplate, routes, templateRoute } from '@/config/routes';
import {
  getActiveTemplates,
  getRelatedTemplates,
  getTemplate,
  type TemplateSlug,
} from '@/features/templates/catalog';
import { defaultWaxFor } from '@/features/templates/wax';
import { Link } from '@/i18n/navigation';
import { resolveLocaleParam } from '@/i18n/params';
import { pageMetadata } from '@/lib/seo/page-metadata';
import { cn } from '@/lib/utils/cn';

type Params = Promise<{ locale: string; slug: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return getActiveTemplates().map((template) => ({ slug: template.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const { slug } = await params;
  const template = getTemplate(slug);
  if (!template) return {};
  const t = await getTranslations({ locale, namespace: 'templates.items' });
  const key = slug as TemplateSlug;
  return pageMetadata({
    locale,
    path: templateRoute(slug),
    title: t(`${key}.name`),
    description: t(`${key}.description`),
  });
}

/** Template detail (A4) — design-reference/TemplateDetail.dc.html. */
export default async function TemplateDetailPage({ params }: { params: Params }) {
  const locale = await resolveLocaleParam(params);
  const { slug } = await params;
  const template = getTemplate(slug);
  if (!template) notFound();

  const key = template.slug as TemplateSlug;
  const t = await getTranslations({ locale, namespace: 'templates' });
  const tOccasions = await getTranslations({ locale, namespace: 'occasions' });
  const name = t(`items.${key}.name`);
  const occasion = tOccasions(template.occasions[0]!);
  const price = formatPrice(ATELIER_LETTER_PRICE, locale);
  const tierNote =
    template.tier === 'included'
      ? t('detail.tierIncluded')
      : price
        ? t('detail.tierAtelier', { price })
        : t('detail.tierAtelierNoPrice');

  const specs = [
    ['envelope', t(`items.${key}.envelope`)],
    ['paper', t(`items.${key}.paper`)],
    ['opening', t(`detail.openingStyles.${template.opening}`)],
    ['holds', t('detail.holds', { photos: MAX_PHOTOS_PER_LETTER })],
  ] as const;

  return (
    <>
      <div className="mx-auto max-w-[1280px] gutter pt-7">
        <nav aria-label={t('detail.breadcrumb')}>
          <ol className="m-0 flex list-none flex-wrap items-center gap-2.5 p-0 text-small text-ink-muted">
            <li>
              <Link
                href={routes.templates}
                className="inline-flex min-h-11 items-center link-underline text-ink-muted hover:text-ink"
              >
                {t('metaTitle')}
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>{occasion}</li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-ink">
              {name}
            </li>
          </ol>
        </nav>
      </div>

      <TemplateWaxProvider initialWax={defaultWaxFor(template.theme)}>
        <section className="mx-auto grid max-w-[1280px] grid-cols-[repeat(auto-fit,minmax(min(460px,100%),1fr))] items-start gap-16 gutter pt-6 pb-[clamp(72px,8vw,96px)]">
          <TemplatePreview name={name} theme={template.theme} />

          <div className="flex flex-col gap-7">
            <Eyebrow>
              {occasion} · {t(`tier.${template.tier}`)}
            </Eyebrow>
            <h1 className="m-0 font-serif text-[clamp(56px,6vw,88px)] leading-[0.95] font-normal">
              {name}
            </h1>
            <p className="m-0 max-w-[480px] font-serif text-[clamp(20px,2vw,24px)] leading-[1.45] text-ink-soft italic">
              {t(`items.${key}.description`)}
            </p>
            <WaxPicker />
            <dl className="m-0 grid grid-cols-[minmax(110px,160px)_minmax(0,1fr)] border-t border-ink text-[15px]">
              {specs.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="border-b border-ink/16 py-3.5 pr-4 text-ink-muted">
                    {t(`detail.specs.${label}`)}
                  </dt>
                  <dd className="m-0 border-b border-ink/16 py-3.5">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap items-center gap-3.5">
              <ButtonLink href={createWithTemplate(key)} size="lg">
                {t('detail.start', { name })}
              </ButtonLink>
              <FavouriteButton slug={key} />
            </div>
            <p className="m-0 text-small text-ink-muted">{tierNote}</p>
          </div>
        </section>
      </TemplateWaxProvider>

      <section className="mx-auto flex max-w-[1280px] flex-col gap-11 border-t border-ink/14 gutter pt-[clamp(64px,7vw,88px)] pb-[clamp(80px,9vw,120px)]">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <h2 className="m-0 font-serif text-[clamp(38px,4vw,48px)] leading-none font-normal">
            {t('detail.related')}
          </h2>
          <QuietLink href={routes.templates} arrow>
            {t('detail.wholeCollection')}
          </QuietLink>
        </div>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-x-10 gap-y-12 p-0">
          {getRelatedTemplates(key).map((related, index) => {
            const relatedKey = related.slug as TemplateSlug;
            return (
              <li key={related.slug} className={cn(index === 1 && 'tablet:mt-10')}>
                <TemplateCard
                  slug={related.slug}
                  theme={related.theme}
                  name={t(`items.${relatedKey}.name`)}
                  nameSize="md"
                />
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
