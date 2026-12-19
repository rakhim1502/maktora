import { safeTimeZone } from './time';

/**
 * Dates as letters write them: "18-dekabr, payshanba, 08:00" in Uzbek,
 * "Thursday 18 December, 08:00" in English.
 *
 * Uzbek names are written out here rather than taken from Intl: several
 * browsers (including Chromium builds on phones) ship without Uzbek month
 * names and print "M12 18". Only the numeric parts come from Intl, which
 * every browser supports for any time zone.
 */

const UZ_MONTHS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
] as const;
const UZ_MONTHS_SHORT = [
  'yan',
  'fev',
  'mar',
  'apr',
  'may',
  'iyn',
  'iyl',
  'avg',
  'sen',
  'okt',
  'noy',
  'dek',
] as const;
const UZ_WEEKDAYS = [
  'yakshanba',
  'dushanba',
  'seshanba',
  'chorshanba',
  'payshanba',
  'juma',
  'shanba',
] as const;
const UZ_WEEKDAYS_SHORT = ['Yak', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha'] as const;

export interface LetterDateOptions {
  weekday?: 'long' | 'short';
  /** Short month names ("18-dek"). */
  shortMonth?: boolean;
  year?: boolean;
  time?: boolean;
}

function parts(date: Date, timeZone: string) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: safeTimeZone(timeZone),
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(values.weekday ?? '');
  return {
    year: Number(values.year),
    month: Number(values.month) - 1,
    day: Number(values.day),
    weekday,
    time: `${values.hour}:${values.minute}`,
  };
}

/** "Seshanba, 15-dekabr" (D1's date line). */
export function uzDeskDate(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  const weekday = UZ_WEEKDAYS[p.weekday] ?? '';
  return `${weekday.charAt(0).toLocaleUpperCase('uz')}${weekday.slice(1)}, ${p.day}-${UZ_MONTHS[p.month]}`;
}

export function formatLetterDate(
  date: Date,
  locale: string,
  timeZone: string,
  { weekday, shortMonth = false, year = false, time = false }: LetterDateOptions = {},
): string {
  if (locale !== 'uz') {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: safeTimeZone(timeZone),
      day: 'numeric',
      month: shortMonth ? 'short' : 'long',
      ...(weekday ? { weekday } : {}),
      ...(year ? { year: 'numeric' } : {}),
      ...(time ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
    }).format(date);
  }
  const p = parts(date, timeZone);
  const month = (shortMonth ? UZ_MONTHS_SHORT : UZ_MONTHS)[p.month];
  let text = `${p.day}-${month}`;
  if (year) text = `${p.year}-yil ${text}`;
  if (weekday === 'long') text += `, ${UZ_WEEKDAYS[p.weekday]}`;
  if (weekday === 'short') text = `${UZ_WEEKDAYS_SHORT[p.weekday]}, ${text}`;
  if (time) text += `, ${p.time}`;
  return text;
}
