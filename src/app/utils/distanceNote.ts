/**
 * A word of context next to a distance: "Closest" for the nearest masjid of all,
 * "Far" for anything beyond FAR_MILES (the other side of the region, e.g. Tampa ↔
 * Orlando). Same threshold the Upcoming Salah card uses for "within reach".
 */

export const FAR_MILES = 25;

export type DistanceNote = 'closest' | 'far' | null;

export function distanceNote(distance: number | null | undefined, isClosest: boolean): DistanceNote {
  if (distance === null || distance === undefined) return null;
  if (isClosest) return 'closest';
  if (distance > FAR_MILES) return 'far';
  return null;
}

/** id of the nearest masjid, or null without a location */
export function closestMosqueId<T extends { id: string; latitude: number; longitude: number; temporarilyHidden?: boolean }>(
  mosques: T[],
  at: { lat: number; lng: number } | null,
  distance: (lat1: number, lng1: number, lat2: number, lng2: number) => number,
): string | null {
  if (!at) return null;
  let best: { id: string; d: number } | null = null;
  for (const m of mosques) {
    if (m.temporarilyHidden || !Number.isFinite(m.latitude) || !Number.isFinite(m.longitude)) continue;
    const d = distance(at.lat, at.lng, m.latitude, m.longitude);
    if (!best || d < best.d) best = { id: m.id, d };
  }
  return best?.id ?? null;
}
