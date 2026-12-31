import { calculatePrayerTimes } from './prayerTimes';
import type { SkyWindow } from '../content/themes';

export interface Place { lat: number; lng: number; label: string; timeZone?: string }

/** Shown until we know where the visitor is. Has its own time zone, so the
 *  times are right for Tampa wherever the page is opened. */
export const TAMPA: Place = { lat: 27.9506, lng: -82.4572, label: 'Tampa', timeZone: 'America/New_York' };

const LOCAL_METHODS: [zones: string[], code: string, name: string][] = [
  [['Asia/Karachi', 'Asia/Kolkata', 'Asia/Calcutta', 'Asia/Dhaka', 'Asia/Kabul', 'Asia/Kuala_Lumpur', 'Asia/Kuching'], 'Karachi', 'Karachi'],
  [['Asia/Singapore', 'Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'Asia/Pontianak', 'Asia/Brunei'], 'Singapore', 'Singapore'],
  [['Asia/Riyadh'], 'UmmAlQura', 'Umm al-Qura'],
  [['Africa/Cairo'], 'Egyptian', 'Egyptian'],
  [['Asia/Dubai'], 'Dubai', 'Dubai'],
  [['Asia/Qatar'], 'Qatar', 'Qatar'],
  [['Asia/Kuwait'], 'Kuwait', 'Kuwait'],
  [['Europe/Istanbul'], 'Turkey', 'Diyanet'],
];

/** The usual calculation method where a time zone is. Matches the iPhone
 *  app's per-country defaults (Domain/RegionDefaults.swift). */
export function methodFor(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): { code: string; name: string } {
  const local = LOCAL_METHODS.find(([zones]) => zones.includes(timeZone));
  if (local) return { code: local[1], name: local[2] };
  return /^(America|US|Canada)\/|^Pacific\/Honolulu$/.test(timeZone)
    ? { code: 'NorthAmerica', name: 'ISNA' }
    : { code: 'MuslimWorldLeague', name: 'Muslim World League' };
}

export interface NextUp {
  name: string;
  time: string;
  left: string;
  /** How much of the current window has passed, 0 to 1. */
  done: number;
  /** The two prayers after this one. */
  after: [string, string][];
  /** Today's five adhans. */
  day: [string, string][];
}

export interface LiveDay { live: SkyWindow; windows: Record<SkyWindow, NextUp> }

const ORDER: SkyWindow[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const NAME: Record<SkyWindow, string> = { fajr: 'Fajr', sunrise: 'Sunrise', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };

function left(ms: number): string {
  const m = Math.max(1, Math.ceil(ms / 60000));
  return m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
}

/** The calendar day at the place, `offset` days on, as a local noon. */
export function dayAt(now: number, timeZone?: string, offset = 0): Date {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now).split('-').map(Number);
  return new Date(y, m - 1, d + offset, 12);
}

/**
 * Each prayer window of the day at a place, and which one it is now. The
 * current window counts down for real; the others are drawn part way through,
 * for trying the Sky theme's colours. Null where the sun gives no times.
 */
export function liveDay(now: number, place: Place): LiveDay | null {
  const [before, today, after] = [-1, 0, 1].map((o) => calculatePrayerTimes(place.lat, place.lng, dayAt(now, place.timeZone, o), methodFor(place.timeZone).code));
  const moments = [before, today, after].flatMap((t) => ORDER.map((id) => ({ id, at: t[id].getTime() })));
  if (moments.some((m) => !Number.isFinite(m.at))) return null;

  // Some browsers put a narrow no-break space before AM/PM
  const clock = (at: number) =>
    new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: place.timeZone }).replace(/\s/g, ' ');

  let current = 0;
  moments.forEach((m, i) => { if (m.at <= now) current = i; });
  const live = moments[current].id;

  const windows = {} as Record<SkyWindow, NextUp>;
  ORDER.forEach((id, i) => {
    const isLive = id === live;
    const start = isLive ? current : ORDER.length + i;
    const next = moments[start + 1];
    const span = next.at - moments[start].at;
    const done = isLive ? (now - moments[start].at) / span : 0.6;
    windows[id] = {
      name: NAME[next.id],
      time: clock(next.at),
      left: left(span * (1 - done)),
      done,
      after: moments.slice(start + 2).filter((m) => m.id !== 'sunrise').slice(0, 2).map((m) => [NAME[m.id], clock(m.at)]),
      // After Isha the next Fajr is tomorrow's; keep its row the same as the big time
      day: ORDER.filter((p) => p !== 'sunrise').map((p) => [NAME[p], clock(p === next.id ? next.at : today[p].getTime())]),
    };
  });
  return { live, windows };
}
