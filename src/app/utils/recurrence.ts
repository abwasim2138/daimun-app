import type { Event } from '../App';
import { parseLocalDate } from './dateUtils';
import { formatNthDay } from './nthDayUtils';

type Recurring = NonNullable<Event['recurring']>;

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const validDays = (days: number[]) => [...new Set(days.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);

/** Weekdays (0 = Sunday) a weekly event repeats on: `daysOfWeek` when set, otherwise the single `dayOfWeek`. */
export function weeklyDays(r: Recurring): number[] {
  return validDays(r.daysOfWeek?.length ? r.daysOfWeek : r.dayOfWeek !== undefined ? [r.dayOfWeek] : []);
}

/**
 * The day fields to save for a weekly event. Like the iOS app, `dayOfWeek` keeps
 * the first day so a client that doesn't read `daysOfWeek` still shows one.
 */
export function weeklyFields(days: number[]): Pick<Recurring, 'dayOfWeek' | 'daysOfWeek'> {
  const sorted = validDays(days);
  return { dayOfWeek: sorted[0], daysOfWeek: sorted };
}

/** "Tuesday and Thursday", "Monday to Thursday" (3+ in a row), "Monday, Wednesday and Friday" */
export function formatWeekdays(days: number[]): string {
  const d = validDays(days);
  if (d.length === 7) return 'day';
  if (d.length >= 3 && d[d.length - 1] - d[0] === d.length - 1) return `${DAY_NAMES[d[0]]} to ${DAY_NAMES[d[d.length - 1]]}`;
  const names = d.map((n) => DAY_NAMES[n]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? 'week';
}

/** " at 7:00 PM", but " after Isha" and ", 30 min before Isha" */
function atTime(time: string): string {
  if (/^after\b/i.test(time)) return ` after${time.slice(5)}`;
  if (/\bbefore\b/i.test(time)) return `, ${time}`;
  return time ? ` at ${time}` : '';
}

/** When an event happens, in words: "Every Tuesday and Thursday after Isha" */
export function eventSchedule(event: Event, dateFormat: Intl.DateTimeFormatOptions): string {
  const at = atTime(event.time || '');
  const r = event.recurring;
  if (!r?.enabled) return `${parseLocalDate(event.date).toLocaleDateString('en-US', dateFormat)}${at}`;
  if (r.frequency === 'weekly') return `Every ${formatWeekdays(weeklyDays(r))}${at}`;
  if (r.frequency === 'monthly' && r.dayOfMonth !== undefined) return `Every month on day ${r.dayOfMonth}${at}`;
  if (r.frequency === 'nth-day' && r.nthWeek && r.nthDayOfWeek !== undefined) {
    return `${formatNthDay(r.nthDayOfWeek, r.nthWeek)} of the month${at}`;
  }
  return `Every day${at}`;
}
