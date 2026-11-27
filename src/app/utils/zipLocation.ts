/**
 * "Go by ZIP code": a quick location for people who've turned location off.
 * The ZIP is looked up in a bundled table of Florida ZIP centres (no network,
 * nothing sent anywhere) and remembered on this device until they change it
 * or allow precise location.
 */

const KEY = 'daimun-zip';

export interface ZipLocation {
  zip: string;
  lat: number;
  lng: number;
}

export function cachedZip(): ZipLocation | null {
  try {
    const z = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (z && /^\d{5}$/.test(z.zip) && Number.isFinite(z.lat) && Number.isFinite(z.lng)) return z;
  } catch {
    /* storage blocked or corrupt */
  }
  return null;
}

export function saveZip(z: ZipLocation) {
  try {
    localStorage.setItem(KEY, JSON.stringify(z));
  } catch {
    /* private mode: works for this visit only */
  }
}

export function clearZip() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** "33617" → its centre, or null if it isn't a Florida ZIP we know */
export async function lookupZip(raw: string): Promise<ZipLocation | null> {
  const zip = raw.trim().slice(0, 5);
  if (!/^\d{5}$/.test(zip)) return null;
  const { FL_ZIPS } = await import('../data/flZips');
  const at = FL_ZIPS[zip];
  return at ? { zip, lat: at[0], lng: at[1] } : null;
}
