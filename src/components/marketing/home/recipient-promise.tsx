import { useTranslations } from 'next-intl';
import { Eyebrow, richText } from '@/components/marketing/primitives';
import { QuietLink } from '@/components/ui/quiet-link';
import { routes } from '@/config/routes';

const FEATURES = [
  { key: 'lock', numeral: 'i' },
  { key: 'time', numeral: 'ii' },
  { key: 'media', numeral: 'iii' },
] as const;

/**
 * A1 §4 — burgundy band "Bu — xat, havola emas.": a sample letter sheet next
 * to what the recipient gets. The sheet tilts only from tablet up (E5).
 */
export function RecipientPromise() {
  const t = useTranslations('home');

  return (
    <section className="on-dark bg-burgundy grain gutter py-[clamp(88px,10vw,128px)] text-ivory">
      <div className="mx-auto grid max-w-[1280px] grid-cols-[repeat(auto-fit,minmax(min(480px,100%),1fr))] items-center gap-[clamp(56px,7vw,88px)]">
        <figure className="m-0 flex flex-col gap-[22px] bg-ivory grain p-[clamp(28px,4vw,64px)] text-ink shadow-[0_40px_70px_-36px_rgb(0_0_0/0.6)] tablet:-rotate-[1.5deg]">
          <figcaption className="flex justify-between gap-3 text-label tracking-label text-gold-ink uppercase">
            <span>{t('sampleEyebrow')}</span>
            <span>{t('samplePlace')}</span>
          </figcaption>
          <p className="m-0 font-serif text-[30px] italic">{t('sampleGreeting')}</p>
          <p className="m-0 font-serif text-[clamp(19px,1.9vw,22px)] leading-[1.55]">
            {t('sampleP1')}
          </p>
          <p className="m-0 font-serif text-[clamp(19px,1.9vw,22px)] leading-[1.55]">
            {t('sampleP2')}
          </p>
          <p className="m-0 mt-2 font-script text-[clamp(34px,3.4vw,42px)] leading-none text-burgundy">
            {t('sampleSignature')}
          </p>
        </figure>

        <div className="flex flex-col gap-7">
          <Eyebrow tone="burgundy">{t('recipientEyebrow')}</Eyebrow>
          <h2 className="m-0 font-serif text-[clamp(44px,4.8vw,72px)] leading-none font-normal">
            {t.rich('recipientTitle', richText('burgundy'))}
          </h2>
          <p className="m-0 max-w-[460px] text-[17px] leading-[1.7] text-ivory/86">
            {t('recipientBody')}
          </p>
          <ul className="m-0 flex list-none flex-col border-t border-ivory/25 p-0">
            {FEATURES.map(({ key, numeral }) => (
              <li
                key={key}
                className="flex items-baseline gap-6 border-b border-ivory/25 py-[18px] text-[15px]"
              >
                <span aria-hidden className="w-7 shrink-0 font-serif text-[20px] text-gold-soft">
                  {numeral}
                </span>
                <span>{t(`recipientFeatures.${key}`)}</span>
              </li>
            ))}
          </ul>
          <QuietLink href={routes.sampleLetter} arrow onDark className="self-start">
            {t('openSample')}
          </QuietLink>
        </div>
      </div>
    </section>
  );
}
