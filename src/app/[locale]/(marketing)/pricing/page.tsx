import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Eyebrow, richText } from '@/components/marketing/primitives';
import {
  PeriodToggle,
  PlanPriceView,
  PricingPeriodProvider,
  SubscriptionPrice,
} from '@/components/marketing/pricing-period';
import { ButtonLink } from '@/components/ui/button-link';
import { QuietLink } from '@/components/ui/quiet-link';
import { formatPrice, PLANS } from '@/config/plans';
import { routes } from '@/config/routes';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { getContactEmail } from '@/lib/env';
import { pageMetadata } from '@/lib/seo/page-metadata';
import { cn } from '@/lib/utils/cn';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'pricing' });
  return pageMetadata({
    locale,
    path: routes.pricing,
    title: t('metaTitle'),
    description: t('metaDescription'),
  });
}

/** Pricing (A5) — design-reference/Pricing.dc.html. Prices come from config/plans.ts. */
export default async function PricingPage({ params }: { params: LocaleParams }) {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'pricing' });
  const { single, maktubdosh, atelier } = PLANS;
  // Atelier commissions go through the contact inbox; without one there is nowhere to send them.
  const canContact = getContactEmail() !== null;

  const subscriptionPrices = {
    month: formatPrice(maktubdosh.prices.month, locale),
    year: formatPrice(maktubdosh.prices.year, locale),
  };
  // The period switch only means something once a subscription price exists.
  const showPeriodToggle = Boolean(subscriptionPrices.month || subscriptionPrices.year);
  const soon = { soon: t('priceSoon'), soonLabel: t('priceSoonLabel') };

  return (
    <PricingPeriodProvider>
      <header className="mx-auto flex max-w-[1280px] flex-col items-center gap-[26px] gutter pt-[clamp(64px,8vw,96px)] pb-16 text-center">
        <Eyebrow>{t('eyebrow')}</Eyebrow>
        <h1 className="m-0 max-w-[900px] font-serif text-[clamp(50px,6vw,92px)] leading-[0.98] font-normal text-balance">
          {t.rich('title', richText())}
        </h1>
        <p className="m-0 max-w-[520px] text-[17px] leading-[1.7] text-ink-muted">{t('intro')}</p>
        {showPeriodToggle ? <PeriodToggle /> : null}
      </header>

      <section className="mx-auto max-w-[1280px] gutter pb-[clamp(80px,9vw,112px)]">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] border-y border-ink">
          <PlanCard
            name={t('plans.single.name')}
            tagline={t('plans.single.tagline')}
            price={
              <PlanPriceView
                amount={formatPrice(single.price, locale)}
                suffix={t('per.letter')}
                {...soon}
              />
            }
            cta={
              <ButtonLink href={routes.create} variant="secondary" size="lg" fullWidth>
                {t('plans.single.cta')}
              </ButtonLink>
            }
            features={[
              t('plans.single.features.core'),
              t('plans.single.features.media', {
                photos: single.limits.photosPerLetter,
                minutes: single.limits.voiceNoteSeconds / 60,
              }),
              t('plans.single.features.locks'),
              t('plans.single.features.lifetime'),
            ]}
            className="py-12 tablet:pr-10"
          />

          <PlanCard
            featured
            name={t('plans.maktubdosh.name')}
            badge={t('plans.maktubdosh.badge')}
            tagline={t('plans.maktubdosh.tagline')}
            price={<SubscriptionPrice prices={subscriptionPrices} />}
            cta={
              <ButtonLink
                href={routes.register}
                size="lg"
                fullWidth
                className="bg-ivory text-burgundy hover:bg-white hover:text-burgundy active:bg-white"
              >
                {t('plans.maktubdosh.cta')}
              </ButtonLink>
            }
            features={[
              t('plans.maktubdosh.features.unlimited'),
              t('plans.maktubdosh.features.collection'),
              t('plans.maktubdosh.features.media', {
                photos: maktubdosh.limits.photosPerLetter,
              }),
              t('plans.maktubdosh.features.analytics'),
              t('plans.maktubdosh.features.archive'),
            ]}
            className="on-dark -my-px bg-burgundy grain px-[clamp(24px,3vw,40px)] py-12 text-ivory"
          />

          <PlanCard
            name={t('plans.atelier.name')}
            tagline={t('plans.atelier.tagline')}
            price={
              <PlanPriceView
                amount={formatPrice(atelier.priceFrom, locale)}
                prefix={t('from')}
                {...soon}
              />
            }
            cta={
              canContact ? (
                <ButtonLink href={routes.contact} variant="secondary" size="lg" fullWidth>
                  {t('plans.atelier.cta')}
                </ButtonLink>
              ) : (
                <p className="m-0 flex min-h-13 items-center justify-center border border-ink/20 px-4 text-center font-serif text-[18px] text-ink-muted italic">
                  {t('plans.atelier.ctaSoon')}
                </p>
              )
            }
            features={[
              t('plans.atelier.features.paper'),
              t('plans.atelier.features.monogram'),
              t('plans.atelier.features.signed'),
              t('plans.atelier.features.qr'),
            ]}
            className="py-12 tablet:pl-10"
          />
        </div>
      </section>

      <section className="bg-linen grain gutter py-[clamp(80px,9vw,104px)]">
        <div className="mx-auto grid max-w-[1280px] grid-cols-[repeat(auto-fit,minmax(min(360px,100%),1fr))] gap-16">
          <h2 className="m-0 font-serif text-[clamp(44px,4.4vw,52px)] leading-none font-normal">
            {t.rich('faqTitle', richText())}
          </h2>
          <div className="flex flex-col border-t border-ink">
            <dl className="m-0">
              {(['stopPaying', 'upgrade', 'recipientsPay'] as const).map((key) => (
                <div key={key} className="flex flex-col gap-2 border-b border-ink/20 py-6">
                  <dt className="text-[16px] font-semibold">{t(`faq.${key}.q`)}</dt>
                  <dd className="m-0 text-[15px] leading-[1.7] text-ink-soft">
                    {t(`faq.${key}.a`)}
                  </dd>
                </div>
              ))}
            </dl>
            <QuietLink href={routes.faq} arrow className="mt-6 self-start">
              {t('allQuestions')}
            </QuietLink>
          </div>
        </div>
      </section>
    </PricingPeriodProvider>
  );
}

function PlanCard({
  name,
  badge,
  tagline,
  price,
  cta,
  features,
  featured = false,
  className,
}: {
  name: string;
  badge?: string;
  tagline: string;
  price: ReactNode;
  cta: ReactNode;
  features: string[];
  featured?: boolean;
  className?: string;
}) {
  return (
    <article className={cn('flex flex-col gap-[22px]', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 font-serif text-[36px] font-normal">{name}</h2>
        {badge ? (
          <span className="text-label tracking-label text-gold-soft uppercase">{badge}</span>
        ) : null}
      </div>
      <p className={cn('m-0 min-h-6 text-[15px]', featured ? 'text-ivory/85' : 'text-ink-muted')}>
        {tagline}
      </p>
      {price}
      {cta}
      <ul className="m-0 mt-2 flex list-none flex-col p-0 text-[15px] leading-normal">
        {features.map((feature) => (
          <li
            key={feature}
            className={cn('border-t py-3', featured ? 'border-ivory/22' : 'border-ink/14')}
          >
            {feature}
          </li>
        ))}
      </ul>
    </article>
  );
}
