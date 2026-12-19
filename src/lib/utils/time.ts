import { uzDeskDate } from './letter-date';

export const DEFAULT_TIMEZONE = 'Asia/Tashkent';

/** The zone if Intl knows it, otherwise Tashkent (Maktora's home zone). */
export function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone }).format(0);
    return timeZone;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export type DayPart = 'morning' | 'day' | 'evening' | 'night';

/** Part of the day in `timeZone`: 5–11 morning, 12–17 day, 18–22 evening, else night. */
export function dayPart(date: Date, timeZone: string): DayPart {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: safeTimeZone(timeZone),
    }).format(date),
  );
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'day';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';
}

/**
 * "Seshanba, 15-dekabr" / "Tuesday 15 December" (D1 header). Uzbek names are
 * our own (see letter-date.ts): browsers often lack them.
 */
export function deskDate(date: Date, locale: 'uz' | 'en', timeZone: string): string {
  if (locale === 'uz') return uzDeskDate(date, safeTimeZone(timeZone));
  const text = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: safeTimeZone(timeZone),
  }).format(date);
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}
