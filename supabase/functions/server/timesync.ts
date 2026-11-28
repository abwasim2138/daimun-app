/**
 * Automatic iqama-time sync.
 *
 * Reads the schedule a masjid already publishes through a prayer-times
 * service and turns it into Daimun data: today's times update the base iqama
 * times, and upcoming changes become scheduled time changes — which is what
 * drives the existing day-before heads-up in the app.
 *
 * Only Fajr, Dhuhr, Asr and Isha are synced. Maghrib is left alone (Daimun
 * stores it as "adhan + N minutes"; sources print a different clock time every
 * day), and so is Jumuah.
 *
 * Deliberately free of Deno and KV so it can be run under Node against the
 * live sources.
 */

export type SyncPrayer = 'fajr' | 'dhuhr' | 'asr' | 'isha';
export const SYNC_PRAYERS: readonly SyncPrayer[] = ['fajr', 'dhuhr', 'asr', 'isha'];

export const PROVIDERS = ['themasjidapp', 'athanplus', 'masjidbox', 'mawaqit', 'icopc', 'mohid'] as const;
export type Provider = (typeof PROVIDERS)[number];

/** A source as sent by the app or saved in config: a known provider and a plain id. */
export const isValidSource = (s: any): s is TimeSource =>
  !!s &&
  (PROVIDERS as readonly string[]).includes(s.provider) &&
  (s.provider === 'mohid' ? MOHID_ID.test(String(s.id)) : /^[A-Za-z0-9_-]+$/.test(String(s.id)));

/** Mohid ids are the masjid's page path, state.city.slug (e.g. "fl.stpetersburg.ispc") */
const MOHID_ID = /^[a-z]{2}\.[a-z0-9-]+\.[a-z0-9-]+$/i;
export interface TimeSource {
  provider: Provider;
  id: string;
}

export interface SourceDay {
  date: string; // YYYY-MM-DD
  iqama: Partial<Record<SyncPrayer, string>>; // raw text as published
  adhan?: Partial<Record<SyncPrayer, string>>;
}

export interface SourceSchedule {
  label: string;
  days: SourceDay[];
  lastUpdated?: string;
}

export interface SyncPlan {
  today: string;
  /** Last date the source has usable times for, or null if none from today on. */
  coveredThrough: string | null;
  /** Prayers whose time today differs from Daimun's. */
  updateNow: { prayer: SyncPrayer; from: string; to: string }[];
  /** Future change points, first day of each new time. */
  upcoming: { prayer: SyncPrayer; time: string; date: string }[];
  warnings: string[];
  /** The source's times for today — remembered so an edit made in Daimun isn't undone later. */
  seen: Partial<Record<SyncPrayer, string>>;
  /** Synced changes the admin deleted or replaced (id → time), so they aren't recreated. */
  dismissed: Record<string, string>;
}

export class SyncError extends Error {}

export const TIMEZONE = 'America/New_York';
export const SYNC_TAG = 'timesync';
const LOOKAHEAD_DAYS = 31;
const USER_AGENT = 'Mozilla/5.0 (compatible; DaimunBot/1.0; +https://daimun.app)';

const LABEL: Record<SyncPrayer, string> = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', isha: 'Isha' };

// Plausible iqama windows (minutes after midnight). Wide enough for every
// season in Florida; a value outside them is an AM/PM slip or a typo.
const RANGE: Record<SyncPrayer, [number, number]> = {
  fajr: [3 * 60 + 30, 9 * 60],
  dhuhr: [11 * 60 + 30, 15 * 60 + 30],
  asr: [14 * 60 + 30, 19 * 60 + 30],
  isha: [18 * 60, 23 * 60 + 59],
};

// ── Dates & times ────────────────────────────────────────────────────────

export function todayIn(tz = TIMEZONE, now = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const isFriday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 5;

export const shortDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Same parsing as the app's timeToMinutes; null instead of 0 when unparseable. */
export function toMinutes(t: string): number | null {
  const m = t.match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);
  if (!m) return null;
  let h = +m[1] % 12;
  if (m[3] === 'PM') h += 12;
  return h * 60 + +m[2];
}

/**
 * Published text → the app's "6:40 AM" form, or null. Sources that omit
 * AM/PM (AthanPlus) get it from the prayer; the range check catches a wrong
 * guess.
 */
export function normalizeTime(raw: string, prayer: SyncPrayer): string | null {
  const m = String(raw).trim().match(/^(\d{1,2}):(\d{2})\s*(?:([AaPp])\.?\s*[Mm]\.?)?$/);
  if (!m) return null;
  const h = +m[1];
  if (h < 1 || h > 12 || +m[2] > 59) return null;
  const period = m[3]
    ? m[3].toUpperCase() === 'P' ? 'PM' : 'AM'
    : prayer === 'fajr' || (prayer === 'dhuhr' && h >= 10 && h <= 11) ? 'AM' : 'PM';
  return `${h}:${m[2]} ${period}`;
}

// ── Finding a masjid's source ────────────────────────────────────────────

/** Find a supported source in a pasted link or a website's HTML. */
export function findSource(text: string): TimeSource | null {
  // themasjidapp links come as themasjidapp.org/<slug-or-id>, with an optional language
  // prefix (/en-us/ico), or as <slug>.themasjidapp.org.
  const tma =
    text.match(/themasjidapp\.org\/(?:(?:en-us|en|es|fr|ar|ur|tr|id|bn|de|ru|pt|so|sw|zh)\/)?([A-Za-z0-9_-]+)/) ||
    text.match(/\/\/(?!www\.|api\.)([a-z0-9-]+)\.themasjidapp\.org/);
  if (tma) return { provider: 'themasjidapp', id: tma[1] };
  const ap = text.match(/timing\.athanplus\.com\/[^"'\s]*?masjid_id=([A-Za-z0-9]+)/);
  if (ap) return { provider: 'athanplus', id: ap[1] };
  const mb = text.match(/masjidbox\.com\/prayer-times\/([A-Za-z0-9_-]+)/);
  if (mb) return { provider: 'masjidbox', id: mb[1] };
  // mawaqit.net/en/<slug>, also /en/m/<slug> and the widget form /en/w/<slug>
  const mw = text.match(/mawaqit\.net\/[a-z]{2}\/(?:[wm]\/)?([A-Za-z0-9_-]+)/);
  if (mw && !/^(?:w|m|mosque|search|login|register|download|about|contact)$/i.test(mw[1])) {
    return { provider: 'mawaqit', id: mw[1].toLowerCase() };
  }
  // Mohid pages live at us.mohid.co/<state>/<city>/<slug>
  const mo = text.match(/mohid\.co\/([a-z]{2})\/([a-z0-9-]+)\/([a-z0-9-]+)/i);
  if (mo) return { provider: 'mohid', id: `${mo[1]}.${mo[2]}.${mo[3]}`.toLowerCase() };
  // Islamic Center of Polk County runs its own prayer-times app
  if (/\b(?:app\.)?icopc\.org\b/i.test(text)) return { provider: 'icopc', id: 'icopc' };
  return null;
}

export function sourceUrl(s: TimeSource): string {
  if (s.provider === 'themasjidapp') return `https://themasjidapp.org/${encodeURIComponent(s.id)}/prayers`;
  if (s.provider === 'masjidbox') return `https://masjidbox.com/prayer-times/${encodeURIComponent(s.id)}`;
  if (s.provider === 'mawaqit') return `https://mawaqit.net/en/${encodeURIComponent(s.id)}`;
  if (s.provider === 'icopc') return 'https://app.icopc.org/#prayers';
  if (s.provider === 'mohid') return `https://us.mohid.co/${s.id.split('.').map(encodeURIComponent).join('/')}`;
  return `https://timing.athanplus.com/masjid/widgets/monthly?masjid_id=${encodeURIComponent(s.id)}&theme=2`;
}

async function getPage(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' } });
  if (!res.ok) throw new SyncError(`The schedule page returned an error (HTTP ${res.status}).`);
  return res.text();
}

// ── themasjidapp.org ─────────────────────────────────────────────────────

/**
 * themasjidapp keys iqamas by day of year (Jan 1 = 1) in a 365-slot calendar:
 * in leap years Feb 29 shares Feb 28's slot. Mirrors their own lookup.
 */
export function dayKey(date: string): number {
  const d = new Date(`${date}T00:00:00Z`);
  const y = d.getUTCFullYear();
  const doy = Math.round((d.getTime() - Date.UTC(y, 0, 1)) / 86_400_000) + 1;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return leap && doy > 59 ? doy - 1 : doy;
}

export function parseTheMasjidApp(html: string, from: string, days = LOOKAHEAD_DAYS): SourceSchedule {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new SyncError('Could not find the schedule on the page — its layout may have changed.');
  let masjid: any;
  try {
    masjid = JSON.parse(m[1])?.props?.pageProps?.masjid;
  } catch {
    throw new SyncError('The schedule data on the page could not be read.');
  }
  const iqamas = masjid?.iqamas;
  const keys = iqamas && typeof iqamas === 'object' ? Object.keys(iqamas).map(Number).filter(Number.isFinite) : [];
  if (!keys.length) throw new SyncError('The page has no iqama schedule.');

  // themasjidapp itself falls back to the last entry up to a year back, so a
  // masjid that stopped entering times keeps showing stale ones. Only trust
  // dates inside the span the masjid actually entered.
  const minKey = Math.min(...keys);
  const maxKey = Math.max(...keys);

  const out: SourceDay[] = [];
  for (let i = 0; i <= days; i++) {
    const date = addDays(from, i);
    const key = dayKey(date);
    if (key < minKey || key > maxKey) continue;
    const iqama: SourceDay['iqama'] = {};
    for (const p of SYNC_PRAYERS) {
      // Entries are sparse: a prayer appears only on the day its time changes.
      for (let k = key; k >= minKey; k--) {
        const e = iqamas[k];
        const v = e?.[p] ?? (p === 'dhuhr' ? e?.zuhr : undefined);
        if (v) {
          iqama[p] = String(v);
          break;
        }
      }
    }
    out.push({ date, iqama });
  }

  return {
    label: 'themasjidapp.org',
    days: out,
    lastUpdated: masjid.iqamasLastUpdatedAt ? new Date(masjid.iqamasLastUpdatedAt).toISOString() : undefined,
  };
}

// ── AthanPlus (Masjidal) monthly widget ──────────────────────────────────

const cellText = (c: string) =>
  c.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function parseAthanPlusMonth(html: string): SourceDay[] {
  // The page's own month comes from its "next month" link: …action=next&date=2026-10-01
  const ym = html.match(/action=next&(?:amp;)?date=(\d{4})-(\d{2})-\d{2}/);
  if (!ym) throw new SyncError('Could not tell which month the timetable shows — its layout may have changed.');

  const out: SourceDay[] = [];
  const seen = new Set<number>();
  for (const row of html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || []) {
    const cells = (row.match(/<td[^>]*>[\s\S]*?<\/td>/g) || []).map(cellText);
    // day | hijri | weekday | fajr adhan, iqama | sunrise | dhuhr a, i | asr a, i | maghrib | isha a, i
    if (cells.length !== 13) continue;
    const day = Number(cells[0]);
    if (!Number.isInteger(day) || day < 1 || day > 31 || seen.has(day) || !/\d:\d\d/.test(cells[3])) continue;
    seen.add(day);
    out.push({
      date: `${ym[1]}-${ym[2]}-${String(day).padStart(2, '0')}`,
      adhan: { fajr: cells[3], dhuhr: cells[6], asr: cells[8], isha: cells[11] },
      iqama: { fajr: cells[4], dhuhr: cells[7], asr: cells[9], isha: cells[12] },
    });
  }
  if (!out.length) throw new SyncError('The monthly timetable had no rows — its layout may have changed.');
  return out;
}

// ── MasjidBox ────────────────────────────────────────────────────────────

/** "2026-11-06T13:30:00-05:00" → "1:30 PM", read straight off the string: the offset is the masjid's own. */
function clock12(iso: unknown): string | undefined {
  const m = typeof iso === 'string' ? iso.match(/T(\d{2}):(\d{2})/) : null;
  if (!m) return undefined;
  const h = +m[1];
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * MasjidBox renders its prayer-times page on the server and embeds the
 * week's schedule (adhan and iqama per day, as timestamps with the masjid's
 * own UTC offset) as window.REDUX_STATE. That is what we read — the page as
 * anyone opening it gets it. The week is all it holds.
 */
export function parseMasjidBox(html: string): SourceSchedule {
  const m = html.match(/window\.REDUX_STATE\s*=\s*'([^']*)'/);
  if (!m) return parseMasjidBoxStream(html);
  let athany: any;
  try {
    // The state is URL-encoded, and its Arabic text uses %uXXXX escapes that
    // decodeURIComponent rejects, so keep those literal.
    athany = JSON.parse(decodeURIComponent(m[1].replace(/%u/g, '%25u')))?.masjidbox?.masjidboxAthany;
  } catch {
    throw new SyncError('The schedule data on the page could not be read.');
  }
  const week: any[] = Array.isArray(athany?.timetable) ? athany.timetable : [];
  if (!week.length) throw new SyncError('The page has no prayer schedule.');
  if (athany.isStale === true) {
    throw new SyncError("MasjidBox marks this masjid's times as out of date, so nothing was changed.");
  }

  const days: SourceDay[] = [];
  for (const d of week) {
    const date = typeof d?.date === 'string' ? d.date.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !d.iqamah) continue;
    const iqama: SourceDay['iqama'] = {};
    const adhan: NonNullable<SourceDay['adhan']> = {};
    for (const p of SYNC_PRAYERS) {
      const i = clock12(d.iqamah[p]);
      if (i) iqama[p] = i;
      const a = clock12(d[p]);
      if (a) adhan[p] = a;
    }
    days.push({ date, iqama, adhan });
  }
  return { label: 'MasjidBox', days, lastUpdated: athany.settingLastUpdated };
}

/**
 * The newer MasjidBox page (Nov 2026) streams the same week as a JavaScript
 * object literal rather than JSON: `timetable:$R[18]=[$R[19]={fajr:"…",
 * date:"…", …, iqamah:$R[22]={fajr:"…", …}}, …]`. Each day's adhan times come
 * before its iqamah object, so read day by day up to each `iqamah:`.
 */
export function parseMasjidBoxStream(html: string): SourceSchedule {
  const start = html.indexOf('timetable:$R');
  if (start < 0) throw new SyncError('Could not find the schedule on the page — its layout may have changed.');
  const end = html.indexOf('isStale:', start);
  const tt = html.slice(start, end > 0 ? end : undefined);
  if (end > 0 && /^isStale:(?:!0|true)/.test(html.slice(end))) {
    throw new SyncError("MasjidBox marks this masjid's times as out of date, so nothing was changed.");
  }
  const fields = (text: string) => {
    const out: Record<string, string> = {};
    for (const f of text.matchAll(/(?:^|[{,])(fajr|dhuhr|asr|isha|date):"([^"]+)"/g)) out[f[1]] ??= f[2];
    return out;
  };
  const days: SourceDay[] = [];
  let from = 0;
  for (const iq of tt.matchAll(/iqamah:\$R\[\d+\]=\{([^}]*)\}/g)) {
    const before = fields(tt.slice(from, iq.index));
    from = iq.index! + iq[0].length;
    const date = before.date?.slice(0, 10) ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const after = fields(`{${iq[1]}`);
    const iqama: SourceDay['iqama'] = {};
    const adhan: NonNullable<SourceDay['adhan']> = {};
    for (const p of SYNC_PRAYERS) {
      const i = clock12(after[p]);
      if (i) iqama[p] = i;
      const a = clock12(before[p]);
      if (a) adhan[p] = a;
    }
    days.push({ date, iqama, adhan });
  }
  if (!days.length) throw new SyncError('The page has no prayer schedule.');
  const updated = html.slice(end > 0 ? end : 0).match(/settingLastUpdated:"([^"]+)"/)?.[1];
  return { label: 'MasjidBox', days, lastUpdated: updated };
}

// ── Mawaqit ──────────────────────────────────────────────────────────────

/** The JSON object assigned right after `marker` in a page's script (brace-matched, string-aware). */
export function jsonAfter(html: string, marker: string): any | null {
  const at = html.indexOf(marker);
  const start = at < 0 ? -1 : html.indexOf('{', at);
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

const minutesOf = (hhmm: unknown): number | null => {
  const m = typeof hhmm === 'string' ? hhmm.match(/^(\d{1,2}):(\d{2})$/) : null;
  return m ? +m[1] * 60 + +m[2] : null;
};
const clockOf = (mins: number) => {
  const m = ((mins % 1440) + 1440) % 1440, h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/**
 * Mawaqit embeds the masjid's whole year in the page as `confData`: the adhan
 * for every day, and an iqama rule for every day — a fixed "12:45" or "+20"
 * (minutes after that day's adhan). Rules are turned into clock times here.
 * Months are indexed by calendar month, so the next January reuses this one's.
 */
export function parseMawaqit(html: string, from: string, days = LOOKAHEAD_DAYS): SourceSchedule {
  const conf = jsonAfter(html, 'confData');
  if (!conf) throw new SyncError('Could not find the schedule on the page — its layout may have changed.');
  if (conf.iqamaEnabled === false) throw new SyncError('This masjid has not published iqama times on Mawaqit.');
  const { calendar, iqamaCalendar } = conf;
  if (!Array.isArray(calendar) || calendar.length < 12 || !Array.isArray(iqamaCalendar) || iqamaCalendar.length < 12) {
    throw new SyncError('The page has no iqama schedule.');
  }
  const dayRow = (month: any, d: number) => (Array.isArray(month) ? month[d - 1] : month?.[String(d)]);

  const out: SourceDay[] = [];
  for (let i = 0; i <= days; i++) {
    const date = addDays(from, i);
    const [, mo, d] = date.split('-').map(Number);
    const adhanRow = dayRow(calendar[mo - 1], d); // fajr, shuruq, dhuhr, asr, maghrib, isha
    const iqamaRow = dayRow(iqamaCalendar[mo - 1], d); // fajr, dhuhr, asr, maghrib, isha
    if (!Array.isArray(adhanRow) || !Array.isArray(iqamaRow)) continue;

    const adhanAt: Record<SyncPrayer, number | null> = {
      fajr: minutesOf(adhanRow[0]), dhuhr: minutesOf(adhanRow[2]), asr: minutesOf(adhanRow[3]), isha: minutesOf(adhanRow[5]),
    };
    const rule: Record<SyncPrayer, unknown> = { fajr: iqamaRow[0], dhuhr: iqamaRow[1], asr: iqamaRow[2], isha: iqamaRow[4] };

    const iqama: SourceDay['iqama'] = {};
    const adhan: NonNullable<SourceDay['adhan']> = {};
    for (const p of SYNC_PRAYERS) {
      const a = adhanAt[p];
      const r = rule[p];
      const at = typeof r === 'string' && /^\+\d+$/.test(r) ? (a === null ? null : a + Number(r.slice(1))) : minutesOf(r);
      if (a !== null) adhan[p] = clockOf(a);
      if (at !== null) iqama[p] = clockOf(at);
    }
    out.push({ date, iqama, adhan });
  }
  if (!out.length) throw new SyncError('The page has no iqama schedule.');
  return { label: 'Mawaqit', days: out };
}

// ── ICOPC (Islamic Center of Polk County) ────────────────────────────────

const ICOPC_SETTINGS = 'https://app.icopc.org/prayer-settings.php';

/**
 * ICOPC's own app keeps its current iqama times in one settings file:
 * iqamah = [fajr, dhuhr, asr, maghrib, isha] as "HH:MM" (24h), each with a
 * rule. Only today is known — upcoming changes aren't published ahead in a
 * readable form — so the sync keeps today's times current and nothing more.
 */
export function parseIcopc(settings: any, today: string): SourceSchedule {
  const times: unknown = settings?.iqamah;
  const rules: unknown = settings?.iqamah_rules;
  if (!Array.isArray(times) || times.length < 5) throw new SyncError('The ICOPC schedule has no iqama times.');
  if (settings?.ramadan?.enabled === true) {
    throw new SyncError("ICOPC is on its Ramadan schedule, so nothing was changed. It resumes after Ramadan.");
  }
  const slot: Record<SyncPrayer, number> = { fajr: 0, dhuhr: 1, asr: 2, isha: 4 };
  const iqama: SourceDay['iqama'] = {};
  for (const p of SYNC_PRAYERS) {
    const rule = Array.isArray(rules) ? rules[slot[p]] : 'fixed';
    const mins = minutesOf(times[slot[p]]);
    if (rule === 'fixed' && mins !== null) iqama[p] = clockOf(mins);
  }
  return { label: 'ICOPC', days: [{ date: today, iqama }] };
}

// ── Mohid ────────────────────────────────────────────────────────────────

const MOHID_LABEL: Record<string, SyncPrayer> = {
  fajar: 'fajr', fajr: 'fajr', duhar: 'dhuhr', dhuhr: 'dhuhr', zuhr: 'dhuhr', duhr: 'dhuhr', asr: 'asr', isha: 'isha',
};

/**
 * Mohid's prayer-times widget lists today's iqamas, one <li> per prayer:
 * "Fajar <div class="prayer_iqama_div">06:05 AM</div>". Today only, like ICOPC.
 */
export function parseMohid(html: string, today: string): SourceSchedule {
  const iqama: SourceDay['iqama'] = {};
  const daily = html.split(/id="jumm?ah"/)[0]; // stop before the Jumuah tab
  for (const li of daily.match(/<li[^>]*>[\s\S]*?<\/li>/g) || []) {
    const label = li.replace(/<div[\s\S]*$/, '').replace(/<[^>]+>/g, ' ').trim().toLowerCase();
    const p = MOHID_LABEL[label];
    const t = li.match(/prayer_iqama_div[^>]*>\s*(\d{1,2}:\d{2}\s*[AP]M)/i)?.[1];
    if (p && t && !iqama[p]) iqama[p] = t.replace(/\s+/g, ' ');
  }
  if (!Object.keys(iqama).length) throw new SyncError('Could not find iqama times on the Mohid page — its layout may have changed.');
  return { label: 'Mohid', days: [{ date: today, iqama }] };
}

// ── Fetching ─────────────────────────────────────────────────────────────

export async function fetchSchedule(source: TimeSource, today: string): Promise<SourceSchedule> {
  const end = addDays(today, LOOKAHEAD_DAYS);

  if (source.provider === 'themasjidapp') {
    return parseTheMasjidApp(await getPage(sourceUrl(source)), today);
  }
  if (source.provider === 'mawaqit') {
    return parseMawaqit(await getPage(sourceUrl(source)), today);
  }
  if (source.provider === 'icopc') {
    const res = await fetch(ICOPC_SETTINGS, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (!res.ok) throw new SyncError(`The schedule page returned an error (HTTP ${res.status}).`);
    let settings: unknown;
    try { settings = await res.json(); } catch { throw new SyncError('The ICOPC schedule could not be read.'); }
    return parseIcopc(settings, today);
  }
  if (source.provider === 'mohid') {
    return parseMohid(await getPage(`${sourceUrl(source)}/masjid/widget/api/index/?m=prayertimings`), today);
  }
  if (source.provider === 'masjidbox') {
    const week = parseMasjidBox(await getPage(sourceUrl(source)));
    return { ...week, days: week.days.filter((d) => d.date >= today && d.date <= end) };
  }

  const base = sourceUrl(source);
  const days = parseAthanPlusMonth(await getPage(base));
  if (end.slice(0, 7) > today.slice(0, 7)) {
    try {
      // The widget's "next month" link: action=next with this month's first day.
      days.push(...parseAthanPlusMonth(await getPage(`${base}&action=next&date=${today.slice(0, 7)}-01`)));
    } catch {
      // Next month not posted yet — this month alone still covers today.
    }
  }
  return { label: 'AthanPlus', days: days.filter((d) => d.date >= today && d.date <= end) };
}

// ── Planning ─────────────────────────────────────────────────────────────

interface ScheduledChange {
  id: string;
  prayer: string;
  newTime: string;
  startDate: string;
  endDate?: string;
  reason?: string;
  source?: string;
}

/**
 * Deep equality that ignores key order. Records come back from Postgres JSONB
 * with keys reordered, so comparing JSON.stringify output would see every
 * stored change as different from the same change freshly built.
 */
function sameJson(a: unknown, b: unknown): boolean {
  const canon = (v: any): any =>
    Array.isArray(v)
      ? v.map(canon)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]))
        : v;
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

const describe = (iq: any): string =>
  iq?.type === 'offset' ? `${iq.minutes} min after adhan` : iq?.time || '—';

/** The admin's own scheduled change (not one of ours) overriding this prayer today, if any. */
function manualOverride(mosque: any, prayer: SyncPrayer, today: string): ScheduledChange | null {
  const active = ((mosque.scheduledTimeChanges || []) as ScheduledChange[])
    .filter((c) => c.prayer === prayer && c.source !== SYNC_TAG && c.startDate <= today && (!c.endDate || c.endDate >= today))
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  return active[0] || null;
}

/** What Daimun shows for this prayer today, ignoring the admin's own overrides. */
function baseToday(mosque: any, prayer: SyncPrayer, today: string): any {
  // A synced change dated today may not have been folded into the base yet.
  const ours = ((mosque.scheduledTimeChanges || []) as ScheduledChange[])
    .filter((c) => c.prayer === prayer && c.source === SYNC_TAG && c.startDate <= today)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  return ours ? { type: 'fixed', time: ours.newTime } : mosque.iqamaTimes?.[prayer];
}

/** Keep only real, syncable prayer names — the list comes from a request body or stored config. */
export function cleanIgnore(v: unknown): SyncPrayer[] {
  return Array.isArray(v) ? SYNC_PRAYERS.filter((p) => v.includes(p)) : [];
}

/**
 * `ignore` lists prayers this masjid doesn't want followed from the timetable
 * (e.g. a Fajr that moves a minute every day and is set once by hand). It
 * defaults to the masjid's saved choice; the preview passes its own.
 */
export function planSync(
  mosque: any,
  schedule: SourceSchedule,
  today: string,
  ignore: unknown = mosque.timeSync?.ignore,
): SyncPlan {
  const skip = new Set(cleanIgnore(ignore));
  const warnings: string[] = [];
  const series: Record<SyncPrayer, { date: string; time: string }[]> = { fajr: [], dhuhr: [], asr: [], isha: [] };
  // A bad value usually repeats for days (e.g. "8:45 AM" for Isha all month), so group them.
  const skipped = new Map<string, { p: SyncPrayer; raw: string; raws: Set<string>; problem: string; dates: string[] }>();

  for (const day of [...schedule.days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (day.date < today) continue;
    for (const p of SYNC_PRAYERS) {
      if (skip.has(p)) continue;
      const raw = day.iqama[p];
      if (!raw || (p === 'dhuhr' && isFriday(day.date))) continue; // Friday's slot is Jumuah
      const time = normalizeTime(raw, p);
      const mins = time ? toMinutes(time) : null;
      let problem = mins === null ? 'is not a time' : mins < RANGE[p][0] || mins > RANGE[p][1] ? 'is outside the usual range' : '';
      if (!problem && day.adhan?.[p]) {
        const adhan = normalizeTime(day.adhan[p]!, p);
        const a = adhan ? toMinutes(adhan) : null;
        if (a !== null && mins! - a < 2) problem = `is at, or before, its adhan time (${adhan})`;
        else if (a !== null && mins! - a > 120) problem = `doesn't fit its adhan (${adhan})`;
      }
      if (problem) {
        // One warning per prayer and kind of problem — the value and adhan time in the text change daily.
        const key = `${p}|${problem.replace(/\s*\(.*\)$/, '')}`;
        if (!skipped.has(key)) skipped.set(key, { p, raw, raws: new Set(), problem, dates: [] });
        const g = skipped.get(key)!;
        g.raws.add(raw);
        g.dates.push(day.date);
        continue;
      }
      series[p].push({ date: day.date, time: time! });
    }
  }
  for (const s of skipped.values()) {
    const when = s.dates.length === 1
      ? shortDate(s.dates[0])
      : `${shortDate(s.dates[0])}–${shortDate(s.dates[s.dates.length - 1])}, ${s.dates.length} days`;
    warnings.push(
      s.raws.size === 1
        ? `${LABEL[s.p]} "${s.raw}" ${s.problem} (${when}) — skipped.`
        : `${LABEL[s.p]} ${s.problem.replace(/\s*\(.*\)$/, '')} on ${s.dates.length} days (${shortDate(s.dates[0])}–${shortDate(s.dates[s.dates.length - 1])}), ` +
            `e.g. "${s.raw}" with adhan ${s.problem.match(/\(([^)]*)\)$/)?.[1] ?? 'the same'} — skipped.`,
    );
  }

  const updateNow: SyncPlan['updateNow'] = [];
  const upcoming: SyncPlan['upcoming'] = [];
  const seen: SyncPlan['seen'] = {};

  // Edits made in Daimun always win. The sync passes on *changes* at the
  // source, and never undoes an edit:
  // - today's time is only updated when the source's time differs from the
  //   one it last saw (i.e. the masjid changed its timetable), not merely
  //   because Daimun differs;
  // - an upcoming synced change the admin deleted or replaced (editing one
  //   deletes it and saves a new entry) isn't recreated unless the source
  //   later moves that change to a different time.
  const sync = mosque.timeSync || {};
  const lastSeen: Record<string, string> = sync.applied || {};
  const present = new Set(((mosque.scheduledTimeChanges || []) as ScheduledChange[]).map((c) => c.id));
  const dateOf = (id: string) => id.slice(5, 15); // sync-YYYY-MM-DD-prayer
  const dismissed: Record<string, string> = {};
  for (const [id, time] of Object.entries((sync.dismissed || {}) as Record<string, string>)) {
    if (dateOf(id) > today) dismissed[id] = time;
  }
  for (const [id, time] of Object.entries((sync.created || {}) as Record<string, string>)) {
    if (!present.has(id) && dateOf(id) > today) dismissed[id] = time;
  }

  for (const p of SYNC_PRAYERS) {
    if (skip.has(p)) continue;
    const points = series[p];
    const current = baseToday(mosque, p, today);
    let prev = current?.type === 'fixed' ? current.time : null;
    if (current?.type === 'offset' && points.length) {
      warnings.push(
        `${LABEL[p]} is set to ${current.minutes} min after the adhan here. Syncing replaces that with the timetable's fixed times. ` +
          `Untick ${LABEL[p]} to keep it as it is.`,
      );
    }

    if (points[0]?.date === today) {
      const override = manualOverride(mosque, p, today);
      // Not while the admin's own schedule (e.g. Ramadan) covers this prayer:
      // when it ends, the base time should still be brought up to date.
      if (!override) seen[p] = points[0].time;
      if (override) {
        if (override.newTime !== points[0].time) {
          warnings.push(
            `${LABEL[p]}: your own schedule${override.reason ? ` "${override.reason}"` : ''} sets ${override.newTime}` +
              `${override.endDate ? ` until ${shortDate(override.endDate)}` : ''}; the source says ${points[0].time}. Left as is.`,
          );
        }
      } else if (prev !== points[0].time && lastSeen[p] !== points[0].time) {
        updateNow.push({ prayer: p, from: describe(current), to: points[0].time });
      }
      prev = points[0].time;
    }

    const changes: { date: string; time: string; was: string | null }[] = [];
    for (const pt of points) {
      if (pt.date === today) continue;
      if (pt.time !== prev) changes.push({ date: pt.date, time: pt.time, was: prev });
      prev = pt.time;
    }

    // A time that changes and changes straight back within a week is usually
    // a row the masjid forgot to update. Hold both halves rather than announce
    // a change that likely isn't happening.
    const held = new Set<number>();
    for (let i = 1; i < changes.length; i++) {
      const [a, b] = [changes[i - 1], changes[i]];
      if (b.time === a.was && (Date.parse(b.date) - Date.parse(a.date)) / 86_400_000 <= 7) {
        held.add(i - 1).add(i);
        warnings.push(
          `${LABEL[p]} goes ${a.was} → ${a.time} on ${shortDate(a.date)}, then back to ${b.time} on ${shortDate(b.date)}. ` +
            `That looks like a slip in the masjid's schedule, so it wasn't scheduled. If it's real, add it as a scheduled change.`,
        );
      }
    }
    changes.forEach((c, i) => {
      if (!held.has(i) && dismissed[`sync-${c.date}-${p}`] !== c.time) {
        upcoming.push({ prayer: p, time: c.time, date: c.date });
      }
    });
  }

  const covered = schedule.days.filter((d) => d.date >= today).map((d) => d.date).sort();
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || SYNC_PRAYERS.indexOf(a.prayer) - SYNC_PRAYERS.indexOf(b.prayer));

  return {
    today,
    coveredThrough: covered.length ? covered[covered.length - 1] : null,
    updateNow,
    upcoming,
    warnings,
    seen,
    dismissed,
  };
}

/**
 * Apply a plan to a mosque record. Returns the updated record, or null if
 * nothing changed (so a no-op run doesn't touch updatedAt).
 */
export function applyPlan(mosque: any, plan: SyncPlan, label: string): any | null {
  const iqamaTimes = { ...mosque.iqamaTimes };
  // Fold any of our changes already in effect into the base first, so
  // replacing our list below can't drop a time that's already showing.
  for (const p of SYNC_PRAYERS) {
    const b = baseToday(mosque, p, plan.today);
    if (b && b !== mosque.iqamaTimes?.[p]) iqamaTimes[p] = b;
  }
  for (const u of plan.updateNow) iqamaTimes[u.prayer] = { type: 'fixed', time: u.to };

  const theirs = ((mosque.scheduledTimeChanges || []) as ScheduledChange[]).filter((c) => c.source !== SYNC_TAG);

  const ours: ScheduledChange[] = plan.upcoming.map((u) => ({
    id: `sync-${u.date}-${u.prayer}`,
    prayer: u.prayer,
    newTime: u.time,
    startDate: u.date,
    reason: `Synced from ${label}`,
    source: SYNC_TAG,
  }));

  // What this run saw and scheduled, so the next run can tell the admin's
  // edits apart from changes at the source.
  const timeSync = {
    ...mosque.timeSync,
    applied: Object.fromEntries(
      Object.entries({ ...(mosque.timeSync?.applied || {}), ...plan.seen }).filter(
        ([p]) => !cleanIgnore(mosque.timeSync?.ignore).includes(p as SyncPrayer),
      ),
    ),
    created: Object.fromEntries(ours.map((c) => [c.id, c.newTime])),
    dismissed: plan.dismissed,
  };

  const next = { ...mosque, iqamaTimes, scheduledTimeChanges: [...theirs, ...ours], timeSync };
  const visible =
    !sameJson(next.iqamaTimes, mosque.iqamaTimes) ||
    !sameJson(next.scheduledTimeChanges, mosque.scheduledTimeChanges || []);
  if (!visible && sameJson(timeSync, mosque.timeSync)) return null;
  if (!visible) return next;
  // Only a change people can see bumps updatedAt. autoUpdatedAt marks it as
  // ours, so the app can say "Auto-updated" — any later admin save bumps
  // updatedAt past it and the label goes back to "Updated".
  const now = new Date().toISOString();
  return { ...next, updatedAt: now, autoUpdatedAt: now };
}
