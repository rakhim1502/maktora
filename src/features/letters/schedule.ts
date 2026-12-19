import { safeTimeZone } from '@/lib/utils/time';

/**
 * Opening time (S07 "Ochilish") and link lifetime. A sender picks a date and
 * a time on someone's clock ("Kimning vaqti bo‘yicha"); the database stores
 * the instant in UTC plus that zone, so the recipient's 08:00 stays 08:00.
 */

export interface LocalDateTime {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, 24-hour */
  time: string;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Offset of `timeZone` from UTC at `instant`, in minutes (Tashkent: +300). */
export function zoneOffsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTimeZone(timeZone),
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}

/**
 * The instant at which the wall clock in `timeZone` shows `local`. Returns
 * null for an impossible date or time. A wall time skipped by a daylight-
 * saving change resolves to the moment just after the change.
 */
export function zonedToUtc(local: LocalDateTime, timeZone: string): Date | null {
  const d = DATE.exec(local.date);
  const t = TIME.exec(local.time);
  if (!d || !t) return null;
  const [year, month, day] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const naive = Date.UTC(year, month - 1, day, Number(t[1]), Number(t[2]));
  const check = new Date(naive);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  // Two passes settle the offset across a daylight-saving boundary.
  let guess = naive - zoneOffsetMinutes(new Date(naive), timeZone) * 60_000;
  guess = naive - zoneOffsetMinutes(new Date(guess), timeZone) * 60_000;
  return new Date(guess);
}

/** The wall-clock date and time of `instant` in `timeZone`. */
export function utcToZoned(instant: Date, timeZone: string): LocalDateTime {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTimeZone(timeZone),
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

export const EXPIRY_POLICIES = ['never', 'after_first_open', 'after_30_days'] as const;
export type ExpiryPolicy = (typeof EXPIRY_POLICIES)[number];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** "After the first opening": long enough to finish reading, reload, come back that day. */
export const AFTER_FIRST_OPEN_GRACE_MS = 24 * HOUR;
export const AFTER_DAYS = 30;

/**
 * When the link stops working, or null for never.
 * - after_30_days counts from when the letter becomes readable (its opening
 *   time, or its sealing if it opens at once) — a letter scheduled for next
 *   year is not dead before it opens;
 * - after_first_open counts from the first opening, so it is unknown (null)
 *   until then;
 * - the plan's own link lifetime applies on top, whichever ends first.
 */
export function linkExpiresAt(input: {
  policy: ExpiryPolicy;
  publishedAt: Date;
  scheduledAt: Date | null;
  firstOpenedAt: Date | null;
  planLifetimeDays: number | null;
}): Date | null {
  const readableFrom =
    input.scheduledAt && input.scheduledAt > input.publishedAt
      ? input.scheduledAt
      : input.publishedAt;
  const candidates: number[] = [];
  if (input.policy === 'after_30_days') candidates.push(readableFrom.getTime() + AFTER_DAYS * DAY);
  if (input.policy === 'after_first_open' && input.firstOpenedAt) {
    candidates.push(input.firstOpenedAt.getTime() + AFTER_FIRST_OPEN_GRACE_MS);
  }
  if (input.planLifetimeDays !== null)
    candidates.push(readableFrom.getTime() + input.planLifetimeDays * DAY);
  return candidates.length ? new Date(Math.min(...candidates)) : null;
}

/** Days and hours until `target` ("2 kun · 14 soat"), never negative. */
export function timeUntil(
  target: Date,
  now: Date,
): { days: number; hours: number; minutes: number } {
  const ms = Math.max(0, target.getTime() - now.getTime());
  return {
    days: Math.floor(ms / DAY),
    hours: Math.floor((ms % DAY) / HOUR),
    minutes: Math.floor((ms % HOUR) / 60_000),
  };
}

// ── Reminders and retention (scheduled jobs) ─────────────────────────────────

/** Local hour of the "evening before" reminder. */
export const REMINDER_LOCAL_HOUR = 19;
/** No reminder this close to the opening: there is no time left to change anything. */
export const REMINDER_MIN_LEAD_MS = 2 * HOUR;

/**
 * When the "your letter opens tomorrow" reminder may go out: 19:00 on the day
 * before the opening, in the letter's own time zone.
 */
export function reminderSendAt(scheduledAt: Date, timeZone: string): Date | null {
  const { date } = utcToZoned(scheduledAt, timeZone);
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const before = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  return zonedToUtc({ date: before, time: `${REMINDER_LOCAL_HOUR}:00` }, timeZone);
}

/** Whether the reminder is due now (and still worth sending). */
export function isReminderDue(scheduledAt: Date, timeZone: string, now: Date): boolean {
  if (scheduledAt.getTime() - now.getTime() < REMINDER_MIN_LEAD_MS) return false;
  const at = reminderSendAt(scheduledAt, timeZone);
  return at !== null && at.getTime() <= now.getTime();
}

export const RETENTION_DAYS = { one_year: 365, after_open_30d: 30 } as const;

/**
 * Opened letters first opened before this instant are removed under the
 * sender's retention choice; null for "never".
 */
export function retentionCutoff(policy: string, now: Date): Date | null {
  const days = RETENTION_DAYS[policy as keyof typeof RETENTION_DAYS];
  return days ? new Date(now.getTime() - days * DAY) : null;
}
