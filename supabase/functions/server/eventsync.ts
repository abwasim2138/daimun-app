/**
 * Events from a masjid's own calendar on themasjidapp.org.
 *
 * themasjidapp gives each event a machine-readable rule next to the text:
 *   "Mondays at 6:30 PM"             RRULE:FREQ=WEEKLY;BYDAY=MO;BYHOUR=18;BYMINUTE=30
 *   "Once on October 23 at 6:45 PM"  RDATE:20261023T184500Z
 * (the RDATE says Z but is the masjid's local wall-clock time, as its text shows).
 *
 * The same rules as the iqama sync apply: events an admin entered in Daimun are
 * never touched, an event that overlaps one of theirs is left out, an edit an
 * admin makes to a synced event is kept, and one they delete stays deleted.
 *
 * Free of Deno and KV so it can be tested under Node against the live page.
 */

export interface DaimunEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD for one-off events, '' for recurring
  time: string; // "6:30 PM" or "After Isha"
  description?: string;
  recurring?: {
    enabled: boolean;
    frequency: 'daily' | 'weekly' | 'monthly' | 'nth-day';
    dayOfWeek?: number;
    dayOfMonth?: number;
    nthWeek?: 'first' | 'second' | 'third' | 'fourth' | 'last';
    nthDayOfWeek?: number;
  };
  source?: 'themasjidapp';
}

export interface TmaEvent {
  id: number | string;
  name?: string;
  desc?: string;
  timeDesc?: string;
  timeRule?: string;
  isJuma?: unknown;
}

export const SYNCED_PREFIX = 'tma-';
export const isSyncedEventId = (id: unknown) => typeof id === 'string' && id.startsWith(SYNCED_PREFIX);
export const isSynced = (e: { id?: string }) => isSyncedEventId(e?.id);

export function eventsUrl(id: string): string {
  return `https://themasjidapp.org/${encodeURIComponent(id)}/events`;
}

export function parseTmaEvents(html: string): TmaEvent[] {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("Couldn't find the events on that page.");
  const events = JSON.parse(m[1])?.props?.pageProps?.masjid?.events;
  if (!Array.isArray(events)) throw new Error("Couldn't find the events on that page.");
  return events;
}

// ── One event ────────────────────────────────────────────────────────────

const DAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const NTH: Record<string, 'first' | 'second' | 'third' | 'fourth' | 'last'> = { '1': 'first', '2': 'second', '3': 'third', '4': 'fourth', '-1': 'last' };
const PRAYER: Record<string, string> = {
  fajr: 'Fajr', dhuhr: 'Dhuhr', duhr: 'Dhuhr', zuhr: 'Dhuhr', zohr: 'Dhuhr', asr: 'Asr',
  maghrib: 'Maghrib', maghreb: 'Maghrib', magrib: 'Maghrib', isha: 'Isha', ishaa: 'Isha', jumuah: 'Jumuah', jummah: 'Jumuah', juma: 'Jumuah',
};

const clock = (h: number, m: number) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;

/** "Every Saturday after Asr to Maghreb" → "After Asr"; otherwise the rule's clock time */
function timeFor(timeDesc: string, hour: number | null, minute: number | null): string | null {
  const after = timeDesc.match(/\b(?:after|following)\s+(fajr|dhuhr|duhr|zuhr|zohr|asr|maghrib|maghreb|magrib|isha|ishaa|jumuah|jummah|juma)\b/i);
  if (after) return `After ${PRAYER[after[1].toLowerCase()]}`;
  if (hour === null || hour < 0 || hour > 23) return null;
  return clock(hour, minute ?? 0);
}

/** "FREE COMMUNITY HEALTH FAIR" → "Free Community Health Fair"; mixed case is left alone */
function tidyTitle(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim();
  if (!/[a-z]/.test(t) && /[A-Z]{4}/.test(t)) {
    return t.toLowerCase().replace(/(^|[\s(\-–/])([a-z])/g, (_, p, c) => p + c.toUpperCase());
  }
  return t;
}

function tidyDescription(s: string | undefined): string {
  return (s ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
}

/**
 * One themasjidapp event → Daimun event(s). A weekly event on several days
 * becomes one Daimun event per day (Daimun's weekly rule has a single day).
 * Returns [] for anything past, unclear, or not representable.
 */
export function toDaimunEvents(e: TmaEvent, today: string): DaimunEvent[] {
  if (e.isJuma) return [];
  const title = tidyTitle(String(e.name ?? ''));
  const rule = String(e.timeRule ?? '').trim();
  if (!title || !rule) return [];
  const timeDesc = String(e.timeDesc ?? '');
  if (/no date|tbd|tba|to be announced/i.test(timeDesc)) return []; // e.g. "ICO Court Rental — No date applicable"
  const description = tidyDescription(e.desc);
  const base = { title, description, source: 'themasjidapp' as const };
  const id = `${SYNCED_PREFIX}${e.id}`;

  // One-off date(s): the next one that hasn't passed
  if (/^RDATE:/i.test(rule)) {
    const next = rule.slice(6).split(',')
      .map((d) => d.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/))
      .filter((m): m is RegExpMatchArray => !!m)
      .map((m) => ({ date: `${m[1]}-${m[2]}-${m[3]}`, h: m[4] ? +m[4] : null, min: m[5] ? +m[5] : null }))
      .filter((d) => d.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!next || (next.h === 0 && next.min === 0)) return []; // midnight = a placeholder date, not a real time
    const time = timeFor(timeDesc, next.h, next.min);
    return time ? [{ id, ...base, date: next.date, time }] : [];
  }

  const rr = rule.match(/^RRULE:(.*)$/i);
  if (!rr) return [];
  const p = Object.fromEntries(rr[1].split(';').map((kv) => kv.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]));
  if (p.UNTIL) {
    const u = p.UNTIL.match(/^(\d{4})(\d{2})(\d{2})/);
    if (u && `${u[1]}-${u[2]}-${u[3]}` < today) return []; // the series has ended
  }
  if (p.INTERVAL && p.INTERVAL !== '1') return []; // every other week etc. — Daimun can't say that
  const time = timeFor(timeDesc, p.BYHOUR !== undefined ? +p.BYHOUR : null, p.BYMINUTE !== undefined ? +p.BYMINUTE : null);
  if (!time) return [];

  if (p.FREQ === 'DAILY') return [{ id, ...base, date: '', time, recurring: { enabled: true, frequency: 'daily' } }];

  if (p.FREQ === 'WEEKLY') {
    const days = (p.BYDAY ?? '').split(',').map((d: string) => DAYS[d.trim()]).filter((d: number | undefined) => d !== undefined) as number[];
    if (days.length === 7) return [{ id, ...base, date: '', time, recurring: { enabled: true, frequency: 'daily' } }];
    if (days.length === 1) return [{ id, ...base, date: '', time, recurring: { enabled: true, frequency: 'weekly', dayOfWeek: days[0] } }];
    return days.map((d) => ({ id: `${id}-${d}`, ...base, date: '', time, recurring: { enabled: true, frequency: 'weekly' as const, dayOfWeek: d } }));
  }

  if (p.FREQ === 'MONTHLY') {
    if (p.BYMONTHDAY && /^\d{1,2}$/.test(p.BYMONTHDAY)) {
      return [{ id, ...base, date: '', time, recurring: { enabled: true, frequency: 'monthly', dayOfMonth: +p.BYMONTHDAY } }];
    }
    // "1SA" / "-1SU", or BYDAY=SA with BYSETPOS=1
    const m = (p.BYDAY ?? '').match(/^(-?\d)?(SU|MO|TU|WE|TH|FR|SA)$/);
    const n = m?.[1] ?? p.BYSETPOS;
    if (m && n && NTH[n]) {
      return [{ id, ...base, date: '', time, recurring: { enabled: true, frequency: 'nth-day', nthWeek: NTH[n], nthDayOfWeek: DAYS[m[2]] } }];
    }
  }
  return [];
}

// ── Overlap with what an admin entered ───────────────────────────────────

const STOP = new Set(['the', 'a', 'an', 'for', 'of', 'and', 'with', 'at', 'in', 'on', 'to']);
const titleWords = (s: string) =>
  s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w && !STOP.has(w));

/** Same event under a slightly different name? ("FOOD PANTRY" / "Food Pantry", "Women’s Halaqa" / "Womens Halaqa") */
export function sameTitle(a: string, b: string): boolean {
  const wa = titleWords(a), wb = titleWords(b);
  if (!wa.length || !wb.length) return false;
  if (wa.join(' ') === wb.join(' ')) return true;
  const sa = new Set(wa), sb = new Set(wb);
  const shared = [...sa].filter((w) => sb.has(w)).length;
  return shared / Math.max(sa.size, sb.size) >= 0.75;
}

// ── Deciding what to do ──────────────────────────────────────────────────

/** Canonical JSON (key order doesn't matter), to tell whether a synced event was edited since we wrote it */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object).filter((k) => (v as any)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon((v as any)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}
export const fingerprint = (e: DaimunEvent) =>
  canon({ title: e.title, date: e.date, time: e.time, description: e.description ?? '', recurring: e.recurring ?? null });

export interface EventSyncState {
  /** synced event id → fingerprint of what we last wrote */
  written: Record<string, string>;
  /** synced event ids an admin deleted (recorded by the event DELETE endpoint): never added again */
  dismissed: string[];
}

export interface EventPlan {
  events: DaimunEvent[];
  state: EventSyncState;
  added: string[];
  updated: string[];
  removed: string[];
  overlapping: string[]; // left out because an admin already lists it
  changed: boolean;
}

export function planEvents(current: DaimunEvent[], source: TmaEvent[], today: string, prev?: Partial<EventSyncState>): EventPlan {
  const written: Record<string, string> = { ...(prev?.written ?? {}) };
  const dismissed = new Set(prev?.dismissed ?? []);
  const manual = current.filter((e) => !isSynced(e));
  const synced = new Map(current.filter(isSynced).map((e) => [e.id, e] as const));
  const plan: EventPlan = { events: [...manual], state: { written, dismissed: [] }, added: [], updated: [], removed: [], overlapping: [], changed: false };

  const wanted = new Map<string, DaimunEvent>();
  for (const s of source) for (const ev of toDaimunEvents(s, today)) if (!wanted.has(ev.id)) wanted.set(ev.id, ev);

  for (const [id, ev] of wanted) {
    if (dismissed.has(id)) continue;
    const have = synced.get(id);
    if (!have) {
      // Missing without an explicit delete (e.g. an admin saved the whole masjid from a page opened
      // before the sync added it): put it back. Only a delete of the event itself dismisses it.
      if (manual.some((m) => sameTitle(m.title, ev.title))) { plan.overlapping.push(ev.title); delete written[id]; continue; }
      plan.events.push(ev);
      if (written[id]) plan.updated.push(ev.title); else plan.added.push(ev.title);
      written[id] = fingerprint(ev);
      continue;
    }
    synced.delete(id);
    if (written[id] && fingerprint(have) !== written[id]) { plan.events.push(have); continue; } // an admin edited it: theirs now
    if (manual.some((m) => sameTitle(m.title, ev.title))) { // an admin has since listed it themselves: theirs wins
      plan.overlapping.push(ev.title);
      plan.removed.push(have.title);
      delete written[id];
      continue;
    }
    if (fingerprint(have) !== fingerprint(ev)) plan.updated.push(ev.title);
    plan.events.push(ev);
    written[id] = fingerprint(ev);
  }

  // Synced events the masjid no longer lists (or that are over): drop them, unless an admin has made them their own
  for (const [id, have] of synced) {
    if (written[id] && fingerprint(have) !== written[id]) { plan.events.push(have); continue; }
    plan.removed.push(have.title);
    delete written[id];
  }

  plan.state = { written, dismissed: [...dismissed].sort() };
  plan.changed = plan.added.length + plan.updated.length + plan.removed.length > 0;
  return plan;
}
