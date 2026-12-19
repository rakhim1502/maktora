import { useTranslations } from 'next-intl';
import { Fragment } from 'react';

const RIBBON = [
  'anniversaries',
  'birthdays',
  'proposals',
  'distance',
  'apologies',
  'babies',
  'justBecause',
] as const;

/** A1 §2 — the linen ribbon of occasions, separated by gold dots. */
export function OccasionsRibbon() {
  const t = useTranslations('home');

  return (
    <div className="border-y border-ink/14 bg-linen gutter py-[26px]">
      <ul
        aria-label={t('ribbonLabel')}
        className="m-0 flex list-none flex-wrap justify-center gap-x-7 gap-y-2.5 p-0 font-serif text-[clamp(22px,2.4vw,26px)] italic"
      >
        {RIBBON.map((key, index) => (
          <Fragment key={key}>
            {index > 0 ? (
              <li aria-hidden className="text-gold">
                ·
              </li>
            ) : null}
            <li>{t(`ribbon.${key}`)}</li>
          </Fragment>
        ))}
      </ul>
    </div>
  );
}
