import type { Mosque } from '../App';
import { calculateIqamaTimes } from './iqamaCalculator';
import { formatHijriDate } from './hijriConverter';

/**
 * Data behind the "all masjids" times sheet (/prayer-times): one row per
 * masjid with that day's iqama times. The page renders it as a table, and
 * renderAllTimesImage() draws the same data to a picture people can save or
 * share — so the two can't disagree.
 */

export const PRAYER_COLUMNS = [
  { key: 'fajr', label: 'Fajr' },
  { key: 'dhuhr', label: 'Dhuhr' },
  { key: 'asr', label: 'Asr' },
  { key: 'maghrib', label: 'Maghrib' },
  { key: 'isha', label: 'Isha' },
] as const;

// ── Regions ──────────────────────────────────────────────────────────────

export type RegionKey = 'tampa' | 'orlando';

/** Each masjid belongs to whichever centre it is closest to. */
export const REGIONS: { key: RegionKey; label: string; lat: number; lng: number }[] = [
  { key: 'tampa', label: 'Tampa Bay', lat: 27.9506, lng: -82.4572 },
  { key: 'orlando', label: 'Orlando', lat: 28.5384, lng: -81.3789 },
];

export const regionLabel = (key: RegionKey) => REGIONS.find((r) => r.key === key)!.label;
export const isRegionKey = (v: unknown): v is RegionKey => REGIONS.some((r) => r.key === v);

/** Great-circle distance in miles. */
export function distanceMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3959;
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function regionOf(lat: number, lng: number): RegionKey {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (!lat && !lng)) return 'tampa';
  return REGIONS.reduce((best, r) =>
    distanceMiles(lat, lng, r.lat, r.lng) < distanceMiles(lat, lng, best.lat, best.lng) ? r : best,
  ).key;
}

/** A masjid's region: its own setting if it has one (Polk County sits almost
 * exactly between the two centres), else whichever centre is closer. */
export function regionOfMosque(m: { latitude: number; longitude: number; region?: unknown }): RegionKey {
  return isRegionKey(m.region) ? m.region : regionOf(m.latitude, m.longitude);
}

// ── City from an address ─────────────────────────────────────────────────

// Fallback for addresses that aren't "street, City, FL ZIP". Multi-word names first.
const KNOWN_CITIES = [
  'St. Petersburg', 'St Petersburg', 'Saint Petersburg', 'Tarpon Springs', 'Wesley Chapel', 'Spring Hill',
  'Land O Lakes', 'New Port Richey', 'Pinellas Park', 'Palm Harbor', 'Plant City', 'Apollo Beach',
  'Altamonte Springs', 'Winter Haven', 'Lake Wales', 'Winter Garden', 'Winter Park', 'Lake Mary', 'Saint Cloud', 'St. Cloud', 'St Cloud',
  'Thonotosassa', 'Gibsonton', 'Clearwater', 'Bradenton', 'Zephyrhills', 'Riverview', 'Seffner', 'Valrico',
  'Kissimmee', 'Longwood', 'Casselberry', 'Sanford', 'Apopka', 'Oviedo', 'Maitland', 'Orlando', 'Lakeland',
  'Brandon', 'Sarasota', 'Dunedin', 'Bartow', 'Ruskin', 'Largo', 'Lutz', 'Tampa', 'Sebring',
];

/**
 * The city named in an address. In "street, City, FL ZIP" the part just before
 * the state is the city; that is checked first because a street can contain
 * another city's name ("Old Tampa Hwy" in Kissimmee).
 */
export function cityOf(address: string | undefined): string {
  return tidyCity(rawCityOf(address));
}

/** "Saint Cloud" and "St Cloud" are the same place: show one spelling. */
const tidyCity = (c: string) => c.replace(/^(?:Saint|St)\.?\s+/i, 'St. ');

function rawCityOf(address: string | undefined): string {
  if (!address) return '';
  const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
  const fl = parts.findIndex((p) => /\bFL\b/i.test(p));
  if (fl > 0 && !/\d/.test(parts[fl - 1])) return parts[fl - 1];
  for (const c of KNOWN_CITIES) {
    if (new RegExp(`\\b${c.replace(/\./g, '\\.')}\\b`, 'i').test(address)) return c;
  }
  return fl > 0 ? parts[fl - 1].replace(/\d+/g, '').trim() : '';
}

// ── The sheet ────────────────────────────────────────────────────────────

export interface AllTimesRow {
  id: string;
  name: string;
  city: string;
  region: RegionKey;
  lat: number;
  lng: number;
  /** Iqama time per PRAYER_COLUMNS entry, or null when the masjid doesn't hold that prayer. */
  times: (string | null)[];
  /** Khutbah times, one per Jumuah slot. */
  jumuah: string[];
}

export interface AllTimesModel {
  dateLabel: string;
  hijriLabel: string;
  /** All masjids, A–Z. Filter and re-sort with rowsFor(). */
  rows: AllTimesRow[];
}

/**
 * What a name sorts under. Most masjid names start with the same generic words
 * ("Masjid", "Islamic Center of", the Arabic "Al-"), so sorting on the first
 * letter would pile half the list under M, I and A. Like a library ignoring
 * "The", skip those leading words and sort on the distinctive part:
 * "Masjid Al-Haqq" → Haqq, "Islamic Center of Brandon" → Brandon.
 */
const LEADING_GENERIC = [
  /^the\s+/i,
  /^(?:masjid|masjed|mosque)\s+/i,
  /^(?:islamic|muslim)\s+(?:community\s+)?(?:center|centre|society|association)\s+of\s+/i,
  /^(?:al|an|ar|as|ash|at|ad|az)[-\s]+(?=\S)/i, // Arabic article; needs a hyphen/space so "Albir" and "Aisha" are untouched
];

export function nameSortKey(name: string): string {
  let key = name.trim();
  for (let i = 0; i < 4; i++) {
    const next = LEADING_GENERIC.reduce((k, re) => k.replace(re, ''), key).trim();
    if (!next || next === key) break; // never strip a name down to nothing
    key = next;
  }
  return key.toLowerCase();
}

const byName = (a: AllTimesRow, b: AllTimesRow) =>
  nameSortKey(a.name).localeCompare(nameSortKey(b.name), 'en', { sensitivity: 'base' }) ||
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

export function buildAllTimes(mosques: Mosque[], date: Date): AllTimesModel {
  const rows: AllTimesRow[] = [];
  for (const m of mosques) {
    if (m.temporarilyHidden) continue; // admin hid it while its data is being fixed
    try {
      const t = calculateIqamaTimes(
        m.latitude, m.longitude, m.iqamaTimes, date,
        m.calculationMethod || 'NorthAmerica', m.asrMethod || 'Standard', m.scheduledTimeChanges,
      );
      const offered = (k: string) => !m.offeredPrayers?.length || m.offeredPrayers.includes(k as any);
      const j = t.jumuah ? (Array.isArray(t.jumuah) ? t.jumuah : [t.jumuah]) : [];
      rows.push({
        id: m.id,
        name: m.name,
        city: cityOf(m.address),
        region: regionOfMosque(m),
        lat: m.latitude,
        lng: m.longitude,
        times: PRAYER_COLUMNS.map((c) => (offered(c.key) ? t[c.key].iqama : null)),
        jumuah: j.map((x) => x.khutbah).filter(Boolean),
      });
    } catch {
      // One masjid with bad data shouldn't take the whole sheet down.
    }
  }
  rows.sort(byName);

  return {
    dateLabel: date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
    hijriLabel: formatHijriDate(date),
    rows,
  };
}

export type SortKey = 'distance' | 'name';
export interface LatLng { lat: number; lng: number }

/** Distance in miles from `from` to each masjid, by id. */
export function distancesFrom(rows: AllTimesRow[], from: LatLng | null): Map<string, number> {
  const out = new Map<string, number>();
  if (from) for (const r of rows) out.set(r.id, distanceMiles(from.lat, from.lng, r.lat, r.lng));
  return out;
}

/** One region's rows in the chosen order. Nearest falls back to A–Z for ties and when there is no location. */
export function rowsFor(model: AllTimesModel, region: RegionKey, sort: SortKey, distances: Map<string, number>): AllTimesRow[] {
  const rows = model.rows.filter((r) => r.region === region);
  if (sort === 'distance' && distances.size) {
    return [...rows].sort((a, b) => (distances.get(a.id)! - distances.get(b.id)!) || byName(a, b));
  }
  return [...rows].sort(byName);
}

export const sheetTitle = (region: RegionKey) => `${regionLabel(region)} Iqama Times`;
export const sheetUrl = (region: RegionKey) => (region === 'tampa' ? 'daimun.app/prayer-times' : `daimun.app/prayer-times?region=${region}`);
/** Footer notes, one per line. Jumuah is a khutbah start time, unlike the five daily iqama times. */
export const SHEET_NOTES = [
  "Today's iqama (congregation) times. They can change — please confirm with your masjid.",
  'Jumuah times are when the khutbah (sermon) starts.',
];

/** What gets drawn to a picture: one region, in the order the person is looking at. */
export interface AllTimesImageView {
  title: string;
  url: string;
  dateLabel: string;
  hijriLabel: string;
  rows: AllTimesRow[];
}

// ── Picture ──────────────────────────────────────────────────────────────

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/**
 * Draw the sheet as a PNG. Always light and fixed-width so it reads the same
 * on any phone, in any theme, however it's shared. Distance is left out: it is
 * personal to whoever is looking, and the picture gets passed around.
 */
export function renderAllTimesImage(view: AllTimesImageView): Promise<Blob> {
  const SCALE = 2; // retina-sharp when zoomed on a phone
  const W = 980, PAD = 32;
  const NAME_W = 286, TIME_W = 96, JUMUAH_W = 130; // 286 + 5·96 + 130 = 896 = W − 2·PAD
  const HEAD_H = 118, COLHEAD_H = 46, ROW_MIN = 64, LINE_H = 22, FOOT_H = 108;

  const NAME_FONT = `600 18px ${FONT}`;
  const NAME_LINE = 22, CITY_H = 20;

  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) return Promise.reject(new Error('Image drawing is not available in this browser.'));
  measure.font = NAME_FONT;
  /** Break a name at word boundaries into at most two lines; only a very long second line gets an ellipsis. */
  const wrapName = (name: string): string[] => {
    const maxW = NAME_W - 16;
    if (measure.measureText(name).width <= maxW) return [name];
    const words = name.split(' ');
    let first = '';
    let i = 0;
    for (; i < words.length; i++) {
      const next = first ? `${first} ${words[i]}` : words[i];
      if (first && measure.measureText(next).width > maxW) break;
      first = next;
    }
    let second = words.slice(i).join(' ');
    while (second.length > 1 && measure.measureText(second).width > maxW) second = `${second.slice(0, -2).trimEnd()}…`;
    return second ? [first, second] : [first];
  };
  const layout = new Map(view.rows.map((r) => [r.id, wrapName(r.name)]));

  const rowH = (r: AllTimesRow) => {
    const nameBlock = layout.get(r.id)!.length * NAME_LINE + (r.city ? CITY_H : 0);
    return Math.max(ROW_MIN, nameBlock + 26, Math.max(r.jumuah.length, 1) * LINE_H + 30);
  };
  const H = HEAD_H + COLHEAD_H + view.rows.reduce((h, r) => h + rowH(r), 0) + FOOT_H;

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Image drawing is not available in this browser.'));
  ctx.scale(SCALE, SCALE);

  const text = (s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(s, x, y);
  };
  // Paper tones shared with the on-screen sheet
  const BAND = '#F6F1E7', HEADER_ROW = '#EAE2D2', RULE = '#E8DFCE';

  // Time with a small, muted AM/PM so the numbers are what the eye lands on
  const timeAt = (t: string, cx: number, cy: number) => {
    const i = t.lastIndexOf(' ');
    if (i < 0) return text(t, cx, cy, `600 17px ${FONT}`, '#111827', 'center');
    const clock = t.slice(0, i), ampm = t.slice(i + 1);
    ctx.font = `600 18px ${FONT}`;
    const cw = ctx.measureText(clock).width;
    ctx.font = `500 11px ${FONT}`;
    const aw = ctx.measureText(ampm).width;
    const left = cx - (cw + 3 + aw) / 2;
    text(clock, left, cy, `600 18px ${FONT}`, '#111827', 'left');
    text(ampm, left + cw + 3, cy + 1, `500 11px ${FONT}`, '#9CA3AF', 'left');
  };

  // Page + header band: deep gradient with a faint eight-pointed star pattern
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(0, 0, W, HEAD_H);
  grad.addColorStop(0, '#111827');
  grad.addColorStop(0.55, '#111827');
  grad.addColorStop(1, '#12302A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, HEAD_H);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, HEAD_H);
  ctx.clip();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < W + 56; gx += 56) {
    for (let gy = 0; gy < HEAD_H + 56; gy += 56) {
      const fade = Math.max(0, (gx - W * 0.25) / (W * 0.75)); // strongest on the right, gone by mid-width
      if (fade <= 0) continue;
      ctx.globalAlpha = 0.1 * fade;
      ctx.strokeRect(gx + 15, gy + 15, 26, 26);
      ctx.save();
      ctx.translate(gx + 28, gy + 28);
      ctx.rotate(Math.PI / 4);
      ctx.strokeRect(-13, -13, 26, 26);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(gx + 28, gy + 28, 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
  text('TODAY', PAD, 30, `700 12px ${FONT}`, '#FCD34D');
  text(view.title, PAD, 58, `700 32px ${FONT}`, '#FFFFFF');
  text(`${view.dateLabel}  ·  ${view.hijriLabel}`, PAD, 94, `400 16px ${FONT}`, '#D1D5DB');
  text('Dāimūn', W - PAD, 34, `700 22px ${FONT}`, '#FBBF24', 'right');

  // Column headings
  let y = HEAD_H;
  ctx.fillStyle = HEADER_ROW;
  ctx.fillRect(0, y, W, COLHEAD_H);
  const colX = (i: number) => PAD + NAME_W + i * TIME_W + TIME_W / 2; // centre of prayer column i
  const jumuahX = PAD + NAME_W + 5 * TIME_W + JUMUAH_W / 2;
  const divX = (i: number) => PAD + NAME_W + i * TIME_W; // left edge of prayer column i (6 = Jumuah)
  text('MASJID', PAD, y + COLHEAD_H / 2, `700 13px ${FONT}`, '#374151');
  PRAYER_COLUMNS.forEach((c, i) => text(c.label.toUpperCase(), colX(i), y + COLHEAD_H / 2, `700 13px ${FONT}`, '#374151', 'center'));
  text('JUMUAH', jumuahX, y + COLHEAD_H / 2, `700 13px ${FONT}`, '#374151', 'center');
  y += COLHEAD_H;
  const bodyTop = y;

  // Rows — every other row is shaded so the eye can follow a line across
  view.rows.forEach((r, idx) => {
    const h = rowH(r);
    if (idx % 2 === 1) {
      ctx.fillStyle = BAND;
      ctx.fillRect(0, y, W, h);
    }
    ctx.fillStyle = RULE;
    ctx.fillRect(0, y + h - 1, W, 1);

    const mid = y + h / 2;
    const lines = layout.get(r.id)!;
    const block = lines.length * NAME_LINE + (r.city ? CITY_H : 0);
    const top = mid - block / 2;
    lines.forEach((ln, i) => text(ln, PAD, top + NAME_LINE / 2 + i * NAME_LINE, NAME_FONT, '#111827'));
    if (r.city) text(r.city, PAD, top + lines.length * NAME_LINE + CITY_H / 2, `400 14px ${FONT}`, '#6B7280');
    r.times.forEach((t, i) => (t ? timeAt(t, colX(i), mid) : text('—', colX(i), mid, `500 17px ${FONT}`, '#9CA3AF', 'center')));
    if (r.jumuah.length === 0) {
      text('—', jumuahX, mid, `500 17px ${FONT}`, '#9CA3AF', 'center');
    } else {
      const jt = mid - ((r.jumuah.length - 1) * LINE_H) / 2;
      r.jumuah.forEach((t, i) => timeAt(t, jumuahX, jt + i * LINE_H));
    }
    y += h;
  });

  // Fine column lines down the body, so it reads like a sheet
  ctx.fillStyle = RULE;
  for (let c = 0; c <= 5; c++) ctx.fillRect(divX(c), bodyTop, 1, y - bodyTop);

  // Footer
  SHEET_NOTES.forEach((n, i) => text(n, PAD, y + 30 + i * 22, `400 14px ${FONT}`, '#6B7280'));
  text(view.url, PAD, y + 30 + SHEET_NOTES.length * 22 + 6, `600 15px ${FONT}`, '#059669');

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), 'image/png'),
  );
}
