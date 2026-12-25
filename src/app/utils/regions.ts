/**
 * Tampa Bay / Orlando. No imports on purpose: the SEO and sitemap edge
 * functions use this file too, so a masjid can't land in different regions in
 * the app and in search results.
 */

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
