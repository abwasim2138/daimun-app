/**
 * Janaza announcements from a masjid's public email archive.
 *
 * ISTABA and ICO announce every janaza by email through Mailchimp, whose
 * archive publishes a public RSS feed (the "RSS" link on every campaign page).
 * Each masjid writes its emails to a fixed pattern:
 *   ISTABA, all in the title:
 *     "Salat-ul-Janaza for Sr. Nasima Talukdar, Today Friday 11/27/2026 after Asr Prayer @ 3:55 pm"
 *   ICO, date in the title, name and time in the body:
 *     "Salatul Janazah (TOMORROW) after Dhuhr — 10/22/2026"
 *     "…the passing of Sister Sofia Abid. She was 89 years old."
 *     "…will take place tomorrow, Thursday, October 22th, after Salatul Dhuhr (1:45 PM) at ICO"
 * A strict match turns each one into a Daimun janaza: a masjid, an exact time,
 * and a short note. Anything that doesn't match exactly is skipped rather than
 * guessed, because a wrong time would be shown to the community.
 *
 * Free of Deno and KV so it can be tested under Node against the live feed.
 */

export const TIMEZONE = 'America/New_York';

// ── Times ────────────────────────────────────────────────────────────────

/** Wall-clock time in New York for a UTC instant, as if it were UTC (so differences give the offset). */
function easternWallAsUtc(utcMs: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIMEZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
}

/** "2026-11-27", "15:55" in Tampa time → the UTC instant (handles daylight saving). */
export function easternToUtc(date: string, hhmm: string): Date | null {
  const d = date.match(/^(\d{4})-(\d{2})-(\d{2})$/), t = hhmm.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!d || !t) return null;
  const wall = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
  let utc = wall;
  for (let i = 0; i < 3; i++) utc = wall - (easternWallAsUtc(utc) - utc); // settle on the right offset
  const out = new Date(utc);
  return Number.isNaN(out.getTime()) ? null : out;
}

/**
 * "2026-11-27T20:55:00Z": UTC, whole seconds, no milliseconds. The iOS home
 * screen reads janaza times with a plain ISO8601DateFormatter, which rejects
 * "…:00.000Z" and silently drops the janaza.
 */
export const isoSeconds = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

/**
 * Any janaza time → UTC ISO with a "Z" and no milliseconds, which is what the
 * iOS and Android apps parse. A time with no timezone (what the web admin form sends) means Tampa
 * time. Returns null if it isn't a time at all.
 */
export function toUtcIso(dateTime: unknown): string | null {
  if (typeof dateTime !== 'string') return null;
  const s = dateTime.trim();
  const local = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2}(?::\d{2})?)$/);
  const d = local ? easternToUtc(local[1], local[2]) : /\d{4}-\d{2}-\d{2}T/.test(s) ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? isoSeconds(d) : null;
}

/** Is it inside one of the daily checks (12:00, 5:10 and 10:00 pm Tampa time, with a little slack for the scheduler)? */
export function inCheckWindow(now: Date): boolean {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' })
      .formatToParts(now).map((x) => [x.type, x.value]),
  );
  const m = +p.hour * 60 + +p.minute;
  return (m >= 12 * 60 && m < 12 * 60 + 30) || (m >= 17 * 60 + 10 && m < 17 * 60 + 40) || (m >= 22 * 60 && m < 22 * 60 + 30);
}

// ── The feed ─────────────────────────────────────────────────────────────

/** Only Mailchimp's public archive hosts are ever fetched. */
export function allowedFeedUrl(u: unknown): boolean {
  try {
    const url = new URL(String(u));
    return url.protocol === 'https:' && /^[a-z0-9-]+\.campaign-archive\.com$/i.test(url.hostname) && url.pathname === '/feed';
  } catch {
    return false;
  }
}

export interface FeedItem {
  title: string;
  link: string;
  pubDate: string;
  body: string; // plain text of the email
}

const unCdata = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '');
const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ');

export function parseFeed(xml: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const tag = (name: string) => m[1].match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '';
    const html = unCdata(tag('content:encoded') || tag('description'))
      .replace(/<(style|head|script)[\s\S]*?<\/\1>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|tr|td|h\d|li)>/gi, '\n')
      .replace(/<[^>]+>/g, '');
    out.push({
      title: decode(unCdata(tag('title'))).replace(/\s+/g, ' ').trim(),
      link: decode(unCdata(tag('link'))).trim(),
      pubDate: unCdata(tag('pubDate')).trim(),
      body: decode(html).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n'),
    });
  }
  return out;
}

// ── One announcement ─────────────────────────────────────────────────────

export interface Announcement {
  /** Stable per person and day, so the same notice sent twice is one janaza. */
  key: string;
  name: string;
  at: string; // UTC ISO
  prayer: string;
  clock: string; // "3:55 PM"
  burial: string | null;
  link: string;
}

/** What a masjid's email says, before it is checked and turned into a time. */
interface Raw { name: string; date: string; prayer: string; time: string }

// ISTABA: everything in the title.
const ISTABA_TITLE = new RegExp(
  String.raw`Salat[-\s]*(?:ul|al)?[-\s]*Jana[zd]a[h]?\s+for\s+(?<name>.+?)\s*,?\s*(?:on\s+)?(?:Today\s+)?` +
  String.raw`(?:(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)[a-z]*,?\s*)?` +
  String.raw`(?<date>\d{1,2}/\d{1,2}/\d{2,4})\s+after\s+(?<prayer>[A-Za-z']+)\s+Prayer\s*@\s*(?<time>\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?)`,
  'i',
);

// ICO: the date in the title; the name and the time in the body.
const ICO_TITLE = /^Salat[-\s]*(?:ul|al)?[-\s]*Jana[zd]a[h]?\s*(?:\((?:TODAY|TOMORROW)\)\s*)?after\s+(?<prayer>[A-Za-z'’]+)\s*[—–-]+\s*(?<date>\d{1,2}\/\d{1,2}\/\d{2,4})$/i;
const ICO_NAME = /passing of\s+(?:our\s+(?:dear\s+|beloved\s+)?)?(?<honorific>(?:Brother|Sister|Br\.|Sr\.|Dr\.|Imam|Sh(?:aykh|eikh)\.?)\s+)?(?<name>[A-Z][A-Za-z'’-]*(?:\s+[A-Z][A-Za-z'’-]*){0,5}?)(?=\s*(?:[.,;]|\s+(?:at|from|who|aged?|of|on|in)\b|$))/m;
const ICO_WHEN = /take place\s+(?:today|tomorrow)?[,\s]*(?:[A-Z][a-z]+day,?\s*)?(?<month>[A-Z][a-z]+)\s+(?<day>\d{1,2})(?:st|nd|rd|th)?,?\s+after\s+(?:Salat(?:ul|-ul|\s+al)?\s+)?(?<prayer>[A-Za-z'’]+)\s*\((?<time>\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?)\)/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const samePrayer = (a: string, b: string) => a.toLowerCase().replace(/[^a-z]/g, '').slice(0, 4) === b.toLowerCase().replace(/[^a-z]/g, '').slice(0, 4);

function readRaw(item: FeedItem): Raw | null {
  const a = ISTABA_TITLE.exec(item.title)?.groups;
  if (a) return { name: a.name.replace(/[\s,]+$/, '').trim(), date: a.date, prayer: a.prayer, time: a.time };

  const t = ICO_TITLE.exec(item.title)?.groups;
  if (!t) return null;
  const n = ICO_NAME.exec(item.body)?.groups, w = ICO_WHEN.exec(item.body)?.groups;
  if (!n || !w) return null;
  // The body must agree with the title, or neither is trusted.
  const [mo, da] = t.date.split('/').map(Number);
  if (MONTHS.indexOf(w.month.slice(0, 3).toLowerCase()) + 1 !== mo || +w.day !== da || !samePrayer(w.prayer, t.prayer)) return null;
  const honorific = (n.honorific ?? '').trim().replace(/^Brother$/i, 'Br.').replace(/^Sister$/i, 'Sr.');
  return { name: `${honorific} ${n.name}`.trim(), date: t.date, prayer: t.prayer, time: w.time };
}

const slug = (name: string) =>
  name.toLowerCase().replace(/\b(?:br|sr|brother|sister|dr|mr|mrs|ms|imam|shaykh|sheikh|baby|girl|boy)\b\.?/g, ' ').replace(/[^a-z]+/g, '');

const titleCase = (s: string) => s.replace(/\bPm\b/g, 'PM').replace(/\bAm\b/g, 'AM');

/** "Burial at ISTABA Muslim Cemetery at 4:15 PM", or "Burial at ICO's Muslim Cemetery, 5264 Ingram Road Apopka, FL 32703". */
function burialFrom(body: string): string | null {
  const lines = body.split('\n');
  const i = lines.findIndex((l) => /^burial\b/i.test(l));
  if (i < 0) return null;
  let line = lines[i].replace(/\s*Your Du'?as will be appreciated!?/i, '').replace(/^Burial will be at\b/i, 'Burial at').trim();
  const next = lines[i + 1] ?? '';
  if (/:$/.test(line) && next.length < 80 && /\d/.test(next) && /\b(?:FL|Florida)\b/.test(next)) line = `${line.slice(0, -1)}, ${next}`;
  return titleCase(line.replace(/[.:\s]+$/, '')).slice(0, 110);
}

export function parseAnnouncement(item: FeedItem, mosqueId: string): Announcement | null {
  const r = readRaw(item);
  if (!r) return null;
  const name = r.name;
  if (!name || name.length > 80) return null;

  let [mo, da, yr] = r.date.split('/').map(Number);
  if (yr < 100) yr += 2000;
  const t = r.time.toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])/);
  if (!t) return null;
  const h12 = +t[1], min = +(t[2] ?? 0);
  if (h12 < 1 || h12 > 12 || min > 59 || mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  const hh = (h12 % 12) + (t[3] === 'p' ? 12 : 0);
  if (hh < 5 || hh > 22) return null; // a janaza at 3 am is a misread, not an announcement

  const day = `${yr}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
  const at = easternToUtc(day, `${hh}:${String(min).padStart(2, '0')}`);
  if (!at) return null;

  return {
    key: `${mosqueId}:${day}:${slug(name)}`,
    name,
    at: isoSeconds(at),
    prayer: r.prayer.replace(/^jum+u?['’]?a+h?$/i, 'Jumuah'),
    clock: `${h12}:${String(min).padStart(2, '0')} ${t[3] === 'p' ? 'PM' : 'AM'}`,
    burial: burialFrom(item.body),
    link: item.link,
  };
}

/** What the janaza card shows: short, and none of the family details the email carries. */
export function noteFor(a: Announcement): string {
  return `Salat-ul-Janaza for ${a.name}, after ${a.prayer} prayer at ${a.clock}.${a.burial ? ` ${a.burial}.` : ''}`;
}

export const janazaIdFor = (key: string) => `janaza-auto-${key.replace(/[^a-z0-9]+/gi, '-')}`;

// ── Deciding what to do ──────────────────────────────────────────────────

export interface JanazaPlan {
  create: { id: string; key: string; mosqueId: string; dateTime: string; notes: string; link: string }[];
  /** Still on the list, but the email now gives a different time. */
  update: { id: string; dateTime: string; notes: string }[];
  skipped: string[];
  considered: number;
}

/**
 * @param existing  janaza records by id, as they are now
 * @param seen      keys already handled before (even if the janaza is gone since)
 */
export function planJanazas(
  items: FeedItem[],
  mosqueId: string,
  now: Date,
  existing: Record<string, { dateTime?: string } | undefined>,
  seen: Set<string>,
): JanazaPlan {
  const plan: JanazaPlan = { create: [], update: [], skipped: [], considered: 0 };
  const done = new Set<string>();

  for (const item of items) {
    if (!/jana[zd]a/i.test(item.title)) continue; // the rest of the mailing list (halaqas, food pantry…)
    plan.considered++;
    const a = parseAnnouncement(item, mosqueId);
    if (!a) { plan.skipped.push(`couldn't read: "${item.title.slice(0, 90)}"`); continue; }
    if (done.has(a.key)) continue; // the same notice sent again — newest copy (first in the feed) wins
    done.add(a.key);

    const when = new Date(a.at).getTime();
    if (when < now.getTime()) continue; // already over
    if (when > now.getTime() + 7 * 86_400_000) { plan.skipped.push(`too far ahead: ${a.name} (${a.at.slice(0, 10)})`); continue; }

    const id = janazaIdFor(a.key);
    const record = existing[id];
    const notes = noteFor(a);
    if (!seen.has(a.key)) {
      plan.create.push({ id, key: a.key, mosqueId, dateTime: a.at, notes, link: a.link });
    } else if (record && record.dateTime && new Date(record.dateTime).getTime() !== when) {
      plan.update.push({ id, dateTime: a.at, notes }); // time changed in a later email
    } // else: already posted — or posted and then deleted by an admin, which stays deleted
  }
  return plan;
}
