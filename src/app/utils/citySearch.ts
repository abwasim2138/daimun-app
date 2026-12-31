import type { Place } from './liveDay';

export interface City extends Place { id: number; detail: string }

/**
 * Cities matching what someone typed, anywhere in the world, biggest first.
 * Only the typed name is sent (to Open-Meteo's place search, no key needed).
 * Throws when the search can't be reached.
 */
export async function searchCities(typed: string, signal?: AbortSignal): Promise<City[]> {
  // The search matches a bare name, so "London, UK" looks up "London" and
  // the rest only helps order the answers.
  const [name, ...rest] = typed.split(',').map((s) => s.trim());
  if (name.length < 2) return [];
  const q = new URLSearchParams({ name, count: '20', language: 'en', format: 'json' });
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${q}`, { signal });
  if (!res.ok) throw new Error(`City search failed: ${res.status}`);
  const { results = [] } = await res.json();
  const hint = rest.join(' ').toLowerCase();
  const cities = (results as any[])
    .filter((c) => c.timezone && String(c.feature_code ?? '').startsWith('PPL'))
    .map((c) => ({
      id: c.id, lat: c.latitude, lng: c.longitude, timeZone: c.timezone, label: c.name,
      detail: [c.admin1 !== c.name && c.admin1, c.country].filter(Boolean).join(', '),
      people: c.population ?? 0,
      match: !!hint && `${c.admin1 ?? ''} ${c.country ?? ''} ${c.country_code ?? ''}`.toLowerCase().includes(hint),
    }));
  const seen = new Set<string>();
  return cities
    .sort((a, b) => Number(b.match) - Number(a.match) || b.people - a.people)
    .filter((c) => { const key = `${c.label}|${c.detail}`; return !seen.has(key) && !!seen.add(key); })
    .slice(0, 5)
    .map(({ match, people, ...c }) => c);
}
