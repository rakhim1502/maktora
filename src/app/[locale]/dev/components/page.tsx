import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  CounterFieldDemo,
  FeedbackDemos,
  LoadingButtonDemo,
  SelectionDemos,
} from '@/components/dev/gallery-demos';
import { Envelope, WaxSeal, WAX_COLORS } from '@/components/envelope';
import { LanguageSwitcher } from '@/components/navigation/language-switcher';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState } from '@/components/ui/empty-state';
import { TextField } from '@/components/ui/field';
import { InlineMessage } from '@/components/ui/inline-message';
import { QuietLink } from '@/components/ui/quiet-link';
import { StatusBadge } from '@/components/ui/status-badge';
import { routes } from '@/config/routes';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { areDevRoutesEnabled } from '@/lib/env';

// Evaluated per request so ENABLE_DEV_ROUTES is read at runtime.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Components',
  robots: { index: false, follow: false },
};

function Section({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-9">
      <div className="flex flex-col gap-2.5 border-t border-ink pt-[18px]">
        <span className="eyebrow">{label}</span>
        <h2 className="m-0 font-serif text-[clamp(32px,3.4vw,44px)] leading-none font-normal">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

/**
 * DEVELOPMENT ONLY — component gallery (mirrors design-reference/Components.dc.html).
 * Returns 404 in production unless ENABLE_DEV_ROUTES=true.
 */
export default async function ComponentGalleryPage({ params }: { params: LocaleParams }) {
  if (!areDevRoutesEnabled()) notFound();
  await resolveLocaleParam(params);
  const t = await getTranslations('devGallery');
  const tStatus = await getTranslations('status');
  const tCommon = await getTranslations('common');

  return (
    <main
      id="main"
      className="mx-auto flex max-w-[1440px] flex-col gap-[72px] gutter py-[72px]"
      data-testid="component-gallery"
    >
      <header className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span className="eyebrow">{t('eyebrow')}</span>
          <LanguageSwitcher />
        </div>
        <h1 className="m-0 font-serif text-[clamp(48px,6.6vw,96px)] leading-[0.95] font-normal">
          {t.rich('title', { em: (chunks) => <em className="text-burgundy">{chunks}</em> })}
        </h1>
        <p className="m-0 max-w-[760px] text-[16px] leading-[1.65] text-ink-muted">{t('intro')}</p>
      </header>

      <Section label={t('buttons.heading')} title={t('buttons.title')}>
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-4">
            <Button>{t('buttons.primary')}</Button>
            <LoadingButtonDemo />
            <Button loading loadingLabel={t('buttons.primaryLoading')}>
              {t('buttons.primary')}
            </Button>
            <Button disabled>{t('buttons.primary')}</Button>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Button variant="secondary">{t('buttons.secondary')}</Button>
            <Button variant="secondary" loading loadingLabel={t('buttons.secondaryLoading')}>
              {t('buttons.secondary')}
            </Button>
            <Button variant="secondary" disabled>
              {t('buttons.secondary')}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Button variant="danger">{t('buttons.danger')}</Button>
            <Button variant="danger" loading loadingLabel={t('buttons.dangerLoading')}>
              {t('buttons.danger')}
            </Button>
            <Button variant="danger" disabled>
              {t('buttons.danger')}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <ButtonLink href={routes.home} size="lg">
              {t('buttons.primary')}
            </ButtonLink>
            <ButtonLink href={routes.home} size="sm">
              {t('buttons.primary')}
            </ButtonLink>
            <QuietLink href={routes.home} arrow>
              {t('buttons.quiet')}
            </QuietLink>
          </div>
        </div>
      </Section>

      <Section label={t('fields.heading')} title={t('fields.title')}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-5">
          <TextField
            label={t('fields.nameLabel')}
            placeholder={t('fields.namePlaceholder')}
            help={t('fields.nameHelp')}
          />
          <TextField label={t('fields.nameLabel')} defaultValue="Leyla" />
          <TextField
            label={t('fields.phoneLabel')}
            defaultValue="+998 90 123 45 6"
            error={t('fields.phoneError')}
            inputMode="tel"
          />
          <TextField
            label={t('fields.nameLabel')}
            defaultValue="Amir Karimov"
            success={tCommon('saved')}
          />
          <TextField
            label={t('fields.lockedLabel')}
            defaultValue={t('fields.lockedValue')}
            disabled
          />
          <CounterFieldDemo />
        </div>
      </Section>

      <Section label={t('selection.heading')} title={t('selection.title')}>
        <SelectionDemos />
      </Section>

      <Section label={t('feedback.heading')} title={t('feedback.title')}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-8">
          <div className="flex flex-col gap-3">
            <InlineMessage tone="warning">{t('feedback.warning')}</InlineMessage>
            <InlineMessage tone="error">{t('feedback.error')}</InlineMessage>
            <InlineMessage tone="success">{t('feedback.success')}</InlineMessage>
          </div>
          <FeedbackDemos />
        </div>
      </Section>

      <Section label={t('status.heading')} title={t('status.heading')}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-8">
          <div className="flex flex-wrap content-start gap-2">
            <StatusBadge tone="scheduled">
              {tStatus('scheduled', { date: t('status.scheduledDate') })}
            </StatusBadge>
            <StatusBadge tone="opened">
              {tStatus('opened', { when: t('status.openedWhen') })}
            </StatusBadge>
            <StatusBadge tone="delivered">{tStatus('delivered')}</StatusBadge>
            <StatusBadge tone="draft">{tStatus('draft', { step: 3 })}</StatusBadge>
          </div>
          <EmptyState
            title={t('status.emptyTitle')}
            body={t('status.emptyBody')}
            action={
              <ButtonLink href={routes.home} variant="secondary">
                {t('status.emptyAction')}
              </ButtonLink>
            }
          />
        </div>
      </Section>

      <Section label={t('stationery.heading')} title={t('stationery.title')}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] items-end gap-8">
          <figure className="m-0 flex flex-col gap-2.5" data-testid="envelope-closed">
            <Envelope monogram="L" addressee={t('stationery.addressee')} />
            <figcaption className="text-[13px] text-ink-muted">
              {t('stationery.sealedAddressed')}
            </figcaption>
          </figure>
          <figure className="m-0 flex flex-col gap-2.5" data-testid="envelope-open">
            <Envelope open />
            <figcaption className="text-[13px] text-ink-muted">{t('stationery.open')}</figcaption>
          </figure>
          <figure className="m-0 flex flex-col gap-2.5" data-testid="envelope-night">
            <Envelope
              paper="#2F2A27"
              liner="#B49A70"
              sealColor="#B49A70"
              monogram="N"
              addressee="Nodira"
            />
            <figcaption className="text-[13px] text-ink-muted">{t('stationery.night')}</figcaption>
          </figure>
          <figure className="m-0 flex flex-col gap-2.5" data-testid="wax-seals">
            <div className="grid grid-cols-2 gap-4">
              <WaxSeal color={WAX_COLORS.burgundy} />
              <WaxSeal color={WAX_COLORS.garnet} monogram="L" />
              <WaxSeal color={WAX_COLORS.gold} monogram="A" />
              <WaxSeal color={WAX_COLORS.ink} monogram="N" />
            </div>
            <figcaption className="text-[13px] text-ink-muted">{t('stationery.seals')}</figcaption>
          </figure>
        </div>
      </Section>
    </main>
  );
}
