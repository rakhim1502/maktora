import { useTranslations } from 'next-intl';
import { Numeral, richText } from '@/components/marketing/primitives';
import { cn } from '@/lib/utils/cn';

const ACTS = [
  { key: 'write', numeral: 'I.' },
  { key: 'seal', numeral: 'II.' },
  { key: 'open', numeral: 'III.' },
] as const;

/** A1 §3 — "Marosim, uch pardada": the three acts of every letter. */
export function Ritual() {
  const t = useTranslations('home');

  return (
    <section className="mx-auto max-w-[1280px] gutter pt-[clamp(80px,9vw,120px)] pb-[clamp(88px,10vw,128px)]">
      <div className="mb-[clamp(48px,6vw,72px)] grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] items-end gap-10">
        <h2 className="m-0 font-serif text-[clamp(40px,4.4vw,64px)] leading-[1.02] font-normal">
          {t.rich('ritualTitle', richText())}
        </h2>
        <p className="m-0 max-w-[440px] text-[17px] leading-[1.7] text-ink-muted tablet:justify-self-end">
          {t('ritualIntro')}
        </p>
      </div>

      <ol className="m-0 grid list-none border-t border-ink p-0 desktop:grid-cols-3">
        {ACTS.map(({ key, numeral }, index) => (
          <li
            key={key}
            className={cn(
              'flex flex-col gap-4 pt-9',
              // Stacked: hairlines between acts. Side by side: vertical rules.
              index > 0 && 'mt-9 border-t border-ink/16 desktop:mt-0 desktop:border-t-0',
              index > 0 && 'desktop:border-l desktop:border-ink/16 desktop:pl-9',
              index < ACTS.length - 1 && 'desktop:pr-9',
            )}
          >
            <Numeral size="md">{numeral}</Numeral>
            <h3 className="m-0 font-serif text-[34px] font-medium">{t(`acts.${key}.title`)}</h3>
            <p className="m-0 text-[16px] leading-[1.7] text-ink-muted">{t(`acts.${key}.body`)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
