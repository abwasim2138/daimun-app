import type { LatLng } from './allTimes';

/**
 * The visitor's location, only ever with their permission. Shares the main
 * app's saved GPS fix (localStorage "userLocation", good for 30 minutes), so
 * allowing location on either page covers both. The IP-based guess the main
 * page uses is deliberately not used here: it is only city-accurate, so
 * distances from it would mislead.
 */

const KEY = 'userLocation';
const MAX_AGE_MS = 30 * 60 * 1000;

export function cachedLocation(): LatLng | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.timestamp && Date.now() - p.timestamp < MAX_AGE_MS) {
      return { lat: p.lat, lng: p.lng };
    }
  } catch {
    /* storage unavailable or corrupt — treat as no location */
  }
  return null;
}

/** True when the browser has already been told yes (so reading it won't show a prompt). */
export async function locationAlreadyAllowed(): Promise<boolean> {
  try {
    if (!('geolocation' in navigator) || !navigator.permissions?.query) return false;
    return (await navigator.permissions.query({ name: 'geolocation' as PermissionName })).state === 'granted';
  } catch {
    return false;
  }
}

export type LocationResult = { ok: true; at: LatLng } | { ok: false; denied: boolean };

/** Ask the browser for a position (this is what shows the permission prompt) and remember it. */
export function requestLocation(): Promise<LocationResult> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve({ ok: false, denied: false });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const at = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        try {
          localStorage.setItem(KEY, JSON.stringify({ ...at, timestamp: Date.now() }));
        } catch {
          /* private mode — fine, just not remembered */
        }
        resolve({ ok: true, at });
      },
      (err) => resolve({ ok: false, denied: err.code === err.PERMISSION_DENIED }),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 },
    );
  });
}
