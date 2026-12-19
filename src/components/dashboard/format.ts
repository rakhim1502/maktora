import { useLocale, useTranslations } from 'next-intl';
import { dative } from '@/features/letters/names';
import type { LetterListItem } from '@/features/dashboard/model';
import { formatLetterDate } from '@/lib/utils/letter-date';

/**
 * The dashboard's words for letters: names, dates, "2 soat oldin", statuses.
 * Plain hooks over next-intl, so they work in Server and Client Components;
 * the current time always comes in as a value (rendering never reads a clock).
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function useLetterWords() {
  const t = useTranslations('dashboard');
  const tOccasions = useTranslations('occasions');
  const locale = useLocale() as 'uz' | 'en';

  /** "Leylaga" in Uzbek, "To Leyla" in English, or "No recipient yet". */
  const to = (name: string | null) =>
    name ? t('to.named', { name: locale === 'uz' ? dative(name) : name }) : t('to.none');

  /** The recipient's name as it sits in a sentence ("Leylaga" / "Leyla"). */
  const toInline = (name: string) => (locale === 'uz' ? dative(name) : name);

  const title = (item: Pick<LetterListItem, 'title'>) => item.title ?? t('untitled');

  const occasion = (item: Pick<LetterListItem, 'occasion' | 'occasionCustom'>) => {
    if (item.occasion === 'custom') return item.occasionCustom?.trim() || '—';
    return item.occasion ? tOccasions(item.occasion) : '—';
  };

  const date = (
    iso: string,
    timeZone: string,
    options: Parameters<typeof formatLetterDate>[3] = {},
  ) => formatLetterDate(new Date(iso), locale, timeZone, options);

  /** "hozirgina", "2 soat oldin", "kecha", "3 kun oldin", then a date. */
  const ago = (iso: string, now: Date, timeZone: string) => {
    const diff = now.getTime() - new Date(iso).getTime();
    if (diff < MINUTE) return t('ago.now');
    if (diff < HOUR) return t('ago.minutes', { n: Math.floor(diff / MINUTE) });
    if (diff < DAY) return t('ago.hours', { n: Math.floor(diff / HOUR) });
    if (diff < 2 * DAY) return t('ago.yesterday');
    if (diff < 7 * DAY) return t('ago.days', { n: Math.floor(diff / DAY) });
    return date(iso, timeZone, { shortMonth: true });
  };

  /** "2 kun 14 soatdan so‘ng", "16 kundan so‘ng", "17 yildan so‘ng". */
  const until = (iso: string, now: Date) => {
    const diff = new Date(iso).getTime() - now.getTime();
    if (diff < MINUTE * 5) return t('until.soon');
    if (diff < HOUR) return t('until.minutes', { n: Math.floor(diff / MINUTE) });
    if (diff < DAY) return t('until.hours', { h: Math.floor(diff / HOUR) });
    const d = Math.floor(diff / DAY);
    if (d >= 730) return t('until.years', { y: Math.floor(d / 365.25) });
    if (d < 7) return t('until.daysHours', { d, h: Math.floor((diff % DAY) / HOUR) });
    return t('until.days', { d });
  };

  /** Short date for tables: "18-dek, 08:00", or with the year when it is not this year. */
  const shortDate = (iso: string, timeZone: string, now: Date, time = true) => {
    const year =
      new Date(iso).toLocaleString('en', { timeZone, year: 'numeric' }) !==
      now.toLocaleString('en', { timeZone, year: 'numeric' });
    return date(iso, timeZone, { shortMonth: !year, year, time });
  };

  return { t, locale, to, toInline, title, occasion, date, ago, until, shortDate };
}

export type LetterWords = ReturnType<typeof useLetterWords>;
