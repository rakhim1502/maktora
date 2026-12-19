import { useTranslations } from 'next-intl';
import { Envelope } from '@/components/envelope';
import { ButtonLink } from '@/components/ui/button-link';
import { QuietLink } from '@/components/ui/quiet-link';
import { routes } from '@/config/routes';

/**
 * A1 hero — design-reference/Main.dc.html (section 1).
 *
 * Desktop/tablet: the drawn composition (tilted photo frame, envelope rising
 * at −5°, opening date). Phone: E5 allows rotated objects only on tablet and
 * up, so the envelope sits straight and full-width under the copy.
 */
export function HomeHero() {
  const t = useTranslations('home');

  return (
    <div className="mx-auto max-w-[1280px] gutter">
      <div className="flex flex-wrap justify-between gap-3 border-b border-ink/14 py-[18px] text-[12px] tracking-label text-gold-ink uppercase">
        <span>{t('volume')}</span>
        <span>{t('contents')}</span>
      </div>

      <section className="grid grid-cols-[repeat(auto-fit,minmax(min(520px,100%),1fr))] items-center gap-14 pt-[72px] pb-[104px]">
        <div className="flex flex-col gap-8">
          <h1 className="m-0 font-serif text-[clamp(50px,6.4vw,100px)] leading-[0.98] font-normal tracking-[-0.015em] text-balance">
            {t.rich('heroTitle', {
              em: (chunks) => <em className="text-burgundy">{chunks}</em>,
            })}
          </h1>
          <p className="m-0 max-w-[470px] text-[18px] leading-[1.65] text-ink-muted">
            {t('heroBody')}
          </p>
          <div className="flex flex-wrap items-center gap-7">
            <ButtonLink href={routes.create} size="lg">
              {t('ctaWrite')}
            </ButtonLink>
            <QuietLink href={routes.sampleLetter} arrow>
              {t('ctaSeeOpening')}
            </QuietLink>
          </div>
        </div>

        {/* Composition */}
        <div className="relative tablet:h-[580px]">
          {/* Photo frame: a picture slot awaiting brand photography (see docs). */}
          <div
            aria-hidden
            className="absolute top-0 right-0 hidden h-[78%] w-[64%] rotate-[2.5deg] bg-linen p-3.5 shadow-[0_24px_50px_-34px_rgb(41_37_34/0.5)] tablet:block"
          >
            <div className="h-full w-full bg-rose" />
          </div>
          <div className="relative tablet:absolute tablet:bottom-[34px] tablet:left-0 tablet:w-[74%] tablet:animate-[rise-tilted_1.1s_var(--ease-paper)_both] tablet:drop-shadow-[0_26px_30px_rgb(41_37_34/0.22)]">
            <Envelope
              paper="#F1EADF"
              liner="#642B3B"
              sealColor="#642B3B"
              monogram="L"
              addressee={t('sampleAddressee')}
              label={t('heroIllustration')}
            />
          </div>
          <div
            aria-hidden
            className="mt-5 flex flex-col items-end gap-1 text-right tablet:absolute tablet:right-[4%] tablet:bottom-0 tablet:mt-0"
          >
            <span className="text-[11px] tracking-label text-gold-ink uppercase">
              {t('sampleOpensLabel')}
            </span>
            <span className="font-serif text-[26px] italic">{t('sampleOpensAt')}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
