/**
 * Smart recents for the wheel view: remembers which masajid a person picks,
 * and for which prayer, on this device only (localStorage; never sent anywhere).
 *
 * Each pick adds 1 to a score that halves every HALF_LIFE_DAYS, so frequent and
 * recent picks rank high and a one-off look fades within about a week. Picks are
 * also counted per prayer, so the masjid someone checks for Jumuah ranks first
 * before Jumuah and the one they check for Isha ranks first before Isha.
 */

const KEY = 'daimun-wheel-recents';
const HALF_LIFE_DAYS = 10;
const DAY_MS = 86_400_000;
const MAX_ENTRIES = 30;
/** Weight of picks made for the prayer that is coming up now */
const CONTEXT_WEIGHT = 1.5;
/** Below this a masjid isn't shown as a recent (one pick ≈ 7 days) */
const MIN_SCORE = 0.6;

export interface RecentEntry {
  /** decayed pick count as of `t` */
  s: number;
  /** decayed pick count per prayer slot as of `t` (fajr, dhuhr, jumuah, asr, maghrib, isha) */
  p: Record<string, number>;
  /** last pick, epoch ms */
  t: number;
}
export type RecentsStore = Record<string, RecentEntry>;

const decay = (from: number, to: number) => Math.pow(0.5, Math.max(0, to - from) / (HALF_LIFE_DAYS * DAY_MS));

export function loadRecents(): RecentsStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function save(store: RecentsStore) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* private mode / quota: recents are a nicety */
  }
}

/** Pure update, exported for tests */
export function withVisit(store: RecentsStore, id: string, slot: string | null, now: number): RecentsStore {
  const next: RecentsStore = { ...store };
  const prev = next[id];
  const f = prev ? decay(prev.t, now) : 1;
  const p: Record<string, number> = {};
  if (prev) for (const [k, v] of Object.entries(prev.p)) p[k] = v * f;
  if (slot) p[slot] = (p[slot] ?? 0) + 1;
  next[id] = { s: (prev ? prev.s * f : 0) + 1, p, t: now };

  // Keep the strongest MAX_ENTRIES (scored as of now)
  const ids = Object.keys(next);
  if (ids.length > MAX_ENTRIES) {
    ids
      .sort((a, b) => next[b].s * decay(next[b].t, now) - next[a].s * decay(next[a].t, now))
      .slice(MAX_ENTRIES)
      .forEach((k) => delete next[k]);
  }
  return next;
}

export function recordVisit(id: string, slot: string | null, now = Date.now()) {
  save(withVisit(loadRecents(), id, slot, now));
}

export function clearRecents() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Masajid ranked for this moment: overall picks plus extra weight for picks made for `slot` */
export function rankRecents(store: RecentsStore, slot: string | null, now = Date.now(), limit = 3): string[] {
  return Object.entries(store)
    .map(([id, e]) => {
      const f = decay(e.t, now);
      return { id, score: e.s * f + CONTEXT_WEIGHT * (slot ? (e.p[slot] ?? 0) * f : 0) };
    })
    .filter((x) => x.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.id);
}
