import { MapPin } from 'lucide-react';
import { DistanceTag } from './DistanceTag';
import { Mosque } from '../App';
import { calculateIqamaTimes, getNextPrayer } from '../utils/iqamaCalculator';
import { timeToMinutes, getCurrentMinutes } from '../utils/prayerTimes';

interface UpcomingPrayerCardProps {
  mosques: Mosque[];
  userLocation: { lat: number; lng: number } | null;
  /** id of the nearest masjid of all, for the "Closest" tag */
  closestId?: string | null;
  calculateDistance: (lat1: number, lon1: number, lat2: number, lon2: number) => number;
  onMosqueClick: (mosque: Mosque) => void;
}

interface MosqueWithNextPrayer {
  mosque: Mosque;
  nextPrayer: {
    name: string;
    iqamaTime: string;
    isKhutbah?: boolean;
  };
  minutesUntil: number;
  distance: number | null;
}

/**
 * Per-prayer colours, deep enough for white text: dawn for Fajr, midday gold for Dhuhr,
 * green for Jumuah, late-afternoon amber for Asr, sunset for Maghrib, night for Isha.
 * The same families the header uses for each prayer window.
 */
const UPCOMING_THEMES: Record<string, { bg: string }> = {
  Fajr: { bg: 'from-indigo-600 via-violet-500 to-rose-400 dark:from-indigo-700 dark:via-violet-600 dark:to-rose-500' },
  Dhuhr: { bg: 'from-amber-500 via-orange-500 to-yellow-500 dark:from-amber-600 dark:via-orange-600 dark:to-yellow-600' },
  Jumuah: { bg: 'from-emerald-600 via-teal-500 to-emerald-500 dark:from-emerald-700 dark:via-teal-600 dark:to-emerald-600' },
  Asr: { bg: 'from-orange-500 via-amber-600 to-orange-600 dark:from-orange-600 dark:via-amber-700 dark:to-orange-700' },
  Maghrib: { bg: 'from-orange-500 via-rose-500 to-purple-600 dark:from-orange-600 dark:via-rose-600 dark:to-purple-700' },
  Isha: { bg: 'from-indigo-700 via-blue-800 to-violet-800 dark:from-indigo-800 dark:via-blue-900 dark:to-violet-900' },
};

export function UpcomingPrayerCard({ mosques, userLocation, calculateDistance, onMosqueClick, closestId = null }: UpcomingPrayerCardProps) {
  const UPCOMING_THRESHOLD_MINUTES = 20; // Show if prayer is within 20 minutes
  const MINUTES_PER_MILE = 3; // Conservative estimate: assume 20 mph average (3 min/mile)
  const BUFFER_MINUTES = 2; // Add 2 minute buffer for parking/walking
  // Never suggest a masjid across the region (Tampa ↔ Orlando is ~80 mi): if nothing
  // nearby has an iqama coming up, show nothing rather than a masjid you can't reach.
  const MAX_DISTANCE_MILES = 25;
  
  // Calculate next prayer for each mosque
  const mosquesWithPrayers: MosqueWithNextPrayer[] = mosques.map(mosque => {
    const calculatedTimes = calculateIqamaTimes(
      mosque.latitude,
      mosque.longitude,
      mosque.iqamaTimes,
      new Date(),
      mosque.calculationMethod || 'NorthAmerica',
      mosque.asrMethod || 'Standard',
      mosque.scheduledTimeChanges // same effective times as the rest of the app
    );
    
    const nextPrayer = getNextPrayer(calculatedTimes, mosque.offeredPrayers);
    const currentMinutes = getCurrentMinutes();
    const prayerMinutes = timeToMinutes(nextPrayer.iqamaTime);
    
    // Handle time wrapping around midnight
    let minutesUntil = prayerMinutes - currentMinutes;
    if (minutesUntil < 0) {
      minutesUntil += 24 * 60; // Add 24 hours if prayer is tomorrow
    }
    
    // Calculate distance
    const distance = userLocation 
      ? calculateDistance(userLocation.lat, userLocation.lng, mosque.latitude, mosque.longitude)
      : null;
    
    return {
      mosque,
      nextPrayer,
      minutesUntil,
      distance
    };
  });
  
  // Filter to only upcoming prayers (within threshold)
  const upcomingPrayers = mosquesWithPrayers.filter(
    m => m.minutesUntil <= UPCOMING_THRESHOLD_MINUTES && m.minutesUntil > 0 &&
      // With a location, only masajid within reach of it
      (!userLocation || (m.distance !== null && m.distance <= MAX_DISTANCE_MILES))
  );
  
  // If no upcoming prayers, don't show the card
  if (upcomingPrayers.length === 0) {
    return null;
  }
  
  // Sort by distance first (closest masjid first), then by time
  // This prioritizes nearby masajid over earlier times
  const sortedPrayers = upcomingPrayers.sort((a, b) => {
    // If both have distance data, sort by distance first
    if (a.distance !== null && b.distance !== null) {
      const distanceDiff = a.distance - b.distance;
      // If distance difference is significant (more than 0.5 miles), use that
      if (Math.abs(distanceDiff) > 0.5) {
        return distanceDiff;
      }
      // Otherwise, if very close in distance, sort by time
      return a.minutesUntil - b.minutesUntil;
    }
    
    // If only one has distance data, prioritize the one with distance data
    if (a.distance !== null) return -1;
    if (b.distance !== null) return 1;
    
    // If neither has distance data, sort by time only
    return a.minutesUntil - b.minutesUntil;
  });
  
  // Get the primary suggestion (closest prayer)
  const primarySuggestion = sortedPrayers[0];
  
  // Helper function to check if a masjid is practically reachable
  const isPracticallyReachable = (prayer: MosqueWithNextPrayer): boolean => {
    // If no location data, we can't determine, so assume it's reachable
    if (!userLocation || prayer.distance === null) {
      return true;
    }
    
    // Calculate estimated travel time: distance * minutes per mile + buffer
    const estimatedTravelTime = (prayer.distance * MINUTES_PER_MILE) + BUFFER_MINUTES;
    
    // Must have at least the estimated travel time to be considered reachable
    return prayer.minutesUntil >= estimatedTravelTime;
  };
  
  // Check if there's an alternative with more time for the same prayer
  // AND is practically reachable
  const laterAlternative = sortedPrayers.find(
    m => m.mosque.id !== primarySuggestion.mosque.id && 
         m.minutesUntil > primarySuggestion.minutesUntil &&
         m.nextPrayer.name === primarySuggestion.nextPrayer.name &&
         isPracticallyReachable(m)
  );
  
  const prayerLabel = primarySuggestion.nextPrayer.isKhutbah ? 'Jumuah' : primarySuggestion.nextPrayer.name;
  const theme = UPCOMING_THEMES[prayerLabel] ?? UPCOMING_THEMES.Dhuhr;
  const [clock, meridiem] = (() => {
    const m = primarySuggestion.nextPrayer.iqamaTime.match(/^(.*?)\s*(AM|PM)$/i);
    return m ? [m[1], m[2].toUpperCase()] : [primarySuggestion.nextPrayer.iqamaTime, ''];
  })();
  const soon = primarySuggestion.minutesUntil <= 5;
  const progress = Math.min(100, Math.max(4, ((UPCOMING_THRESHOLD_MINUTES - primarySuggestion.minutesUntil) / UPCOMING_THRESHOLD_MINUTES) * 100));

  return (
    <div className="mb-6 space-y-3">
      {/* Primary Prayer Card: coloured by the prayer, gently animated, three lines to read */}
      <button
        type="button"
        onClick={() => onMosqueClick(primarySuggestion.mosque)}
        className={`upcoming-drift relative w-full overflow-hidden rounded-2xl p-5 text-left text-white shadow-lg ring-1 ring-white/10 cursor-pointer transition-transform active:scale-[0.99] hover:scale-[1.01] bg-gradient-to-br ${theme.bg}`}
        aria-label={`${prayerLabel} at ${primarySuggestion.mosque.name}, ${primarySuggestion.nextPrayer.iqamaTime}, in ${primarySuggestion.minutesUntil} minutes`}
      >
        {/* soft light sweeping across now and then */}
        <span aria-hidden="true" className="upcoming-sheen pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent" />

        <div className="relative flex items-center justify-between gap-3">
          <span className="text-[11px] uppercase tracking-[0.14em] font-semibold text-white/75">Upcoming salah</span>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${soon ? 'bg-white text-gray-900' : 'bg-white/20 text-white'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${soon ? 'bg-rose-500 motion-safe:animate-pulse' : 'bg-white/90'}`} />
            {primarySuggestion.minutesUntil <= 1 ? 'Now' : `in ${primarySuggestion.minutesUntil} min`}
          </span>
        </div>

        <div className="relative mt-2 flex items-end justify-between gap-3">
          <h3 className="text-[30px] leading-none font-bold tracking-tight">{prayerLabel}</h3>
          <div className="text-right leading-none">
            <span className="text-[30px] font-bold tracking-tight tabular-nums">{clock}</span>
            {meridiem && <span className="ml-1 text-[14px] font-semibold text-white/80">{meridiem}</span>}
          </div>
        </div>

        <div className="relative mt-3 flex items-center gap-1.5 text-[14px] text-white/90 min-w-0">
          <MapPin className="w-4 h-4 flex-shrink-0 opacity-80" />
          <span className="font-medium truncate">{primarySuggestion.mosque.name}</span>
          {userLocation && primarySuggestion.distance !== null && (
            <span className="flex-shrink-0 text-white/70">· {primarySuggestion.distance.toFixed(1)} mi</span>
          )}
          {userLocation && <span className="flex-shrink-0"><DistanceTag distance={primarySuggestion.distance} isClosest={primarySuggestion.mosque.id === closestId} onColor /></span>}
        </div>

        {/* fills up as iqama approaches (the card appears 20 minutes before) */}
        <div className="relative mt-4 h-1 rounded-full bg-white/20 overflow-hidden" aria-hidden="true">
          <div className="h-full rounded-full bg-white/90 transition-[width] duration-1000 ease-out" style={{ width: `${progress}%` }} />
        </div>
      </button>

      {/* Alternative Suggestion */}
      {laterAlternative && (
        <div 
          onClick={() => onMosqueClick(laterAlternative.mosque)}
          className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/30 rounded-xl p-4 cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-950/50 transition-all"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="text-xs uppercase tracking-wider text-blue-700 dark:text-blue-400 mb-1 font-semibold">
                More Time Available
              </div>
              <div className="text-gray-900 dark:text-white font-semibold mb-1">
                {laterAlternative.mosque.name}
              </div>
              <div className="text-sm text-gray-700 dark:text-white/70">
                {laterAlternative.nextPrayer.name} at {laterAlternative.nextPrayer.iqamaTime}
                {laterAlternative.distance !== null && (
                  <> • {laterAlternative.distance.toFixed(1)} mi away {laterAlternative.mosque.id === closestId && <DistanceTag distance={laterAlternative.distance} isClosest />}</>
                )}
              </div>
            </div>
            <div className="text-blue-600 dark:text-blue-400 text-xs font-medium bg-blue-100 dark:bg-blue-900/30 px-3 py-1 rounded-full whitespace-nowrap">
              {laterAlternative.minutesUntil} min
            </div>
          </div>
        </div>
      )}
    </div>
  );
}