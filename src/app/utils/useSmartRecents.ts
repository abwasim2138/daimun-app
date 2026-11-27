import { useCallback, useMemo, useRef, useState } from 'react';
import type { Mosque } from '../App';
import { calculateIqamaTimes, getNextPrayer } from './iqamaCalculator';
import { clearRecents, loadRecents, rankRecents, recordVisit } from './smartRecents';

/**
 * Smart recents shared by the card list and the wheel: the masajid this person
 * opens most (and most recently, and for the prayer coming up now) go first.
 *
 * The store is read once per page load, so the list never reorders under
 * someone's finger; picks made now shape the order on their next visit.
 */
export function useSmartRecents(mosques: Mosque[]) {
  const [store, setStore] = useState(loadRecents);

  // The prayer coming up now (from the first masjid's times), e.g. "isha"
  const first = mosques[0];
  const today = new Date().toDateString();
  const slot = useMemo(() => {
    if (!first) return null;
    try {
      const t = calculateIqamaTimes(
        first.latitude, first.longitude, first.iqamaTimes, new Date(),
        first.calculationMethod || 'NorthAmerica', first.asrMethod || 'Standard', first.scheduledTimeChanges,
      );
      return getNextPrayer(t, first.offeredPrayers).name.toLowerCase();
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, today]);
  const slotRef = useRef(slot);
  slotRef.current = slot;

  const recentIds = useMemo(() => rankRecents(store, slot), [store, slot]);

  /** Remember a pick from the card list (the wheel records its own, with the prayer it showed) */
  const remember = useCallback((id: string) => recordVisit(id, slotRef.current), []);
  const clear = useCallback(() => {
    clearRecents();
    setStore({});
  }, []);

  return { recentIds, remember, clear };
}

/** Recents first, in rank order, then everything else in the order given */
export function withRecentsFirst<T extends { id: string }>(list: T[], recentIds: string[]): T[] {
  if (recentIds.length === 0) return list;
  const byId = new Map(list.map((m) => [m.id, m] as const));
  const top = recentIds.map((id) => byId.get(id)).filter((m): m is T => !!m);
  const topIds = new Set(top.map((m) => m.id));
  return [...top, ...list.filter((m) => !topIds.has(m.id))];
}
