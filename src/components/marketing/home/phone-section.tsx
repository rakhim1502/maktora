import { useTranslations } from 'next-intl';
import { Envelope } from '@/components/envelope';
import { Eyebrow, richText } from '@/components/marketing/primitives';

const FEATURES = ['noAccount', 'preview', 'calm', 'opened'] as const;

/**
 * A1 §6 — "Xabarlar kelgan joyda ochiladi": the letter on a phone, and why it
 * is built phone-first. The 4th feature is "you'll know it was opened"
 * (decision #6 removed "keep this letter" from the MVP).
 */
export function PhoneSection() {
  const t = useTranslations('home');

  return (
    <section className="mx-auto grid max-w-[1280px] grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] items-center gap-[clamp(56px,7vw,80px)] border-t border-ink/14 gutter py-[clamp(80px,9vw,112px)]">
      <div className="flex justify-center">
        <PhoneMock
          label={t('phoneMockLabel')}
          eyebrow={t('phoneMockFor')}
          name={t('phoneMockName')}
          hint={t('phoneMockHint')}
        />
      </div>

      <div className="flex flex-col gap-[26px]">
        <Eyebrow>{t('phoneEyebrow')}</Eyebrow>
        <h2 className="m-0 font-serif text-[clamp(40px,4.4vw,64px)] leading-none font-normal">
          {t.rich('phoneTitle', richText())}
        </h2>
        <p className="m-0 max-w-[470px] text-[17px] leading-[1.7] text-ink-muted">
          {t('phoneBody')}
        </p>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-x-10 gap-y-6 p-0 pt-2">
          {FEATURES.map((key) => (
            <li key={key} className="flex flex-col gap-1.5 border-t border-ink pt-4">
              <strong className="text-[15px] font-semibold">
                {t(`phoneFeatures.${key}.title`)}
              </strong>
              <span className="text-[14px] leading-[1.6] text-ink-muted">
                {t(`phoneFeatures.${key}.body`)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** A dark phone showing the sealed arrival screen (C2), drawn, not a screenshot. */
function PhoneMock({
  label,
  eyebrow,
  name,
  hint,
}: {
  label: string;
  eyebrow: string;
  name: string;
  hint: string;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className="flex aspect-[1/2] w-[min(300px,100%)] flex-col items-center justify-center gap-[22px] rounded-[46px] border-[10px] border-ink bg-ink grain p-7 text-center text-ivory shadow-[0_40px_70px_-40px_rgb(41_37_34/0.7)]"
    >
      <span className="text-[10px] tracking-[0.2em] text-gold-soft uppercase">{eyebrow}</span>
      <span className="font-serif text-[52px] leading-none italic">{name}</span>
      <div className="w-[190px] max-w-full">
        <Envelope paper="#F1EADF" liner="#642B3B" sealColor="#642B3B" monogram="L" label={null} />
      </div>
      <span className="text-[12px] text-ivory/75">{hint}</span>
    </div>
  );
}
