import { distanceNote } from '../utils/distanceNote';

/**
 * "Closest" / "Far" pill to sit next to a distance. `onColor` is for coloured
 * backgrounds (the Upcoming Salah card).
 */
export function DistanceTag({ distance, isClosest, onColor = false }: { distance: number | null | undefined; isClosest: boolean; onColor?: boolean }) {
  const note = distanceNote(distance, isClosest);
  if (!note) return null;
  const cls = onColor
    ? 'bg-white/20 text-white'
    : note === 'closest'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
      : 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-white/60';
  return (
    <span className={`inline-flex items-center px-1.5 py-[1px] rounded-md text-[11px] font-semibold leading-tight ${cls}`}>
      {note === 'closest' ? 'Closest' : 'Far'}
    </span>
  );
}
