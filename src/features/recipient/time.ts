const DAY = 86_400_000;

function dayFormat(timeZone: string): Intl.DateTimeFormat {
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
  try {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone });
  } catch {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' });
  }
}

/** Whole calendar days from `now` to `target` on the letter's clock (0 = the same day). */
export function daysUntil(target: Date, now: Date, timeZone: string): number {
  const format = dayFormat(timeZone);
  const dayOf = (d: Date) => Date.parse(`${format.format(d)}T00:00:00Z`);
  return Math.round((dayOf(target) - dayOf(now)) / DAY);
}

/** Time left until `target`, split for "3 kun · 4 soat · 12 daqiqa" (never negative). */
export function timeLeft(
  target: Date,
  now: Date,
): { days: number; hours: number; minutes: number; ms: number } {
  const ms = Math.max(0, target.getTime() - now.getTime());
  const totalMinutes = Math.ceil(ms / 60_000);
  return {
    days: Math.floor(totalMinutes / 1440),
    hours: Math.floor((totalMinutes % 1440) / 60),
    minutes: totalMinutes % 60,
    ms,
  };
}
