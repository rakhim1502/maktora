import { useLocale, useTranslations } from 'next-intl';
import { formatLetterDate, type LetterDateOptions } from '@/lib/utils/letter-date';

/** The panel's dates, sizes and names. Works in Server and Client Components. */
export function useAdminWords(timeZone: string) {
  const t = useTranslations('admin');
  const locale = useLocale() as 'uz' | 'en';

  const date = (iso: string, options: LetterDateOptions = { shortMonth: true, year: true }) =>
    formatLetterDate(new Date(iso), locale, timeZone, options);
  const dateTime = (iso: string) => date(iso, { shortMonth: true, year: true, time: true });

  /** "1 284" in Uzbek, "1,284" in English. */
  const number = (n: number) =>
    String(n).replace(/\B(?=(\d{3})+(?!\d))/gu, locale === 'uz' ? '\u00a0' : ',');

  const bytes = (n: number) => {
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = n / 1024;
    let unit = 0;
    while (value >= 1000 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    const text = value > 0 && value < 10 ? value.toFixed(1) : String(Math.round(value));
    return `${locale === 'uz' ? text.replace('.', ',') : text}\u00a0${units[unit]}`;
  };

  return { t, locale, date, dateTime, number, bytes };
}
