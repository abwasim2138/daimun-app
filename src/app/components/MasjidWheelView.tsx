import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import type { Mosque } from '../App';
import { calculateIqamaTimes, getNextPrayer, type CalculatedIqamaTimes } from '../utils/iqamaCalculator';
import { timeToMinutes } from '../utils/prayerTimes';

/**
 * Experimental mobile "wheel" view of the masjid list (Beta).
 *
 * Left: masjid names on a snapping, picker-style drum. Right: a fixed panel with
 * the centred masjid's prayer and iqama time. The panel crossfades continuously
 * with the scroll position (halfway between two rows, both values sit at ~50%),
 * and only characters that actually differ between the two times move, so
 * masajid that share a time don't flicker.
 *
 * Self-contained: fed the same filtered/sorted list as the card list, which it
 * does not replace.
 */

const ROW_H = 52; // px per row
const VISIBLE = 5; // odd, so one row sits on the centre line
const PAD = ((VISIBLE - 1) / 2) * ROW_H;

type PrayerKey = 'next' | 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

interface Row {
  mosque: Mosque;
  distance: number | null;
  /** Prayer label shown on the right, e.g. "Fajr", "Jumuah" */
  label: string;
  /** "6:10 AM", or null when this masjid doesn't offer the chosen prayer */
  time: string | null;
  /** Small caption over the time: "Iqama" / "Khutbah" */
  caption: string;
  /** Minutes until `time` (negative when it has already passed today) */
  minutesUntil: number | null;
}

interface MasjidWheelViewProps {
  mosques: Mosque[];
  favorites: Set<string>;
  userLocation: { lat: number; lng: number } | null;
  calculateDistance: (lat1: number, lng1: number, lat2: number, lng2: number) => number;
  onDetail: (mosque: Mosque) => void;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

function formatCountdown(mins: number | null): string {
  if (mins === null) return '';
  if (mins < 0) return 'Passed';
  if (mins < 1) return 'Now';
  if (mins < 60) return `in ${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `in ${h}h ${m}m` : `in ${h}h`;
}

/**
 * Crossfades two strings character by character. Characters equal at the same
 * position render once at full opacity; differing ones roll vertically between
 * `a` (progress 0) and `b` (progress 1). Strings are right-aligned by padding
 * the shorter one with figure spaces, so "9:30" vs "10:15" line up on the colon.
 */
function RollingText({ a, b, t, motion }: { a: string; b: string; t: number; motion: boolean }) {
  const len = Math.max(a.length, b.length);
  const pa = a.padStart(len, ' ');
  const pb = b.padStart(len, ' ');
  const shift = motion ? 0.45 : 0; // em of vertical travel
  return (
    <span className="inline-flex" aria-hidden="true">
      {Array.from({ length: len }, (_, i) => {
        const ca = pa[i];
        const cb = pb[i];
        if (ca === cb) return <span key={i} className="whitespace-pre">{ca}</span>;
        return (
          <span key={i} className="inline-grid whitespace-pre">
            <span style={{ gridArea: '1 / 1', opacity: 1 - t, transform: `translateY(${-t * shift}em)` }}>{ca}</span>
            <span style={{ gridArea: '1 / 1', opacity: t, transform: `translateY(${(1 - t) * shift}em)` }}>{cb}</span>
          </span>
        );
      })}
    </span>
  );
}

export function MasjidWheelView({ mosques, favorites, userLocation, calculateDistance, onDetail }: MasjidWheelViewProps) {
  const reducedMotion = usePrefersReducedMotion();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastIndexRef = useRef(0);
  const [pos, setPos] = useState(0); // fractional row index at the centre line
  const [prayer, setPrayer] = useState<PrayerKey>('next');
  const [now, setNow] = useState(() => new Date());

  // Keep countdowns and "next prayer" current
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const isFriday = now.getDay() === 5;

  // Iqama times only change with the list (and the day), not every tick
  const timesById = useMemo(() => {
    const map = new Map<string, CalculatedIqamaTimes>();
    for (const m of mosques) {
      try {
        map.set(
          m.id,
          calculateIqamaTimes(
            m.latitude,
            m.longitude,
            m.iqamaTimes,
            new Date(),
            m.calculationMethod || 'NorthAmerica',
            m.asrMethod || 'Standard',
            m.scheduledTimeChanges
          )
        );
      } catch {
        /* leave out; row shows a dash */
      }
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mosques, now.toDateString()]);

  const rows: Row[] = useMemo(() => {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return mosques.map((mosque) => {
      const distance = userLocation
        ? calculateDistance(userLocation.lat, userLocation.lng, mosque.latitude, mosque.longitude)
        : null;
      const times = timesById.get(mosque.id);
      if (!times) return { mosque, distance, label: '—', time: null, caption: 'Iqama', minutesUntil: null };

      if (prayer === 'next') {
        const next = getNextPrayer(times, mosque.offeredPrayers);
        let diff = timeToMinutes(next.iqamaTime) - nowMin;
        if (diff < 0) diff += 24 * 60; // first prayer tomorrow
        return {
          mosque,
          distance,
          label: next.name,
          time: next.iqamaTime,
          caption: next.isKhutbah ? 'Khutbah' : 'Iqama',
          minutesUntil: diff,
        };
      }

      const offered =
        !mosque.offeredPrayers || mosque.offeredPrayers.length === 0 || mosque.offeredPrayers.includes(prayer);

      // Friday's Dhuhr slot is Jumuah when the masjid has one
      if (prayer === 'dhuhr' && isFriday && times.jumuah) {
        const list = Array.isArray(times.jumuah) ? times.jumuah : [times.jumuah];
        const upcoming = list.find((j) => timeToMinutes(j.khutbah) > nowMin) ?? list[0];
        return {
          mosque,
          distance,
          label: 'Jumuah',
          time: upcoming.khutbah,
          caption: 'Khutbah',
          minutesUntil: timeToMinutes(upcoming.khutbah) - nowMin,
        };
      }

      const label = prayer.charAt(0).toUpperCase() + prayer.slice(1);
      if (!offered) return { mosque, distance, label, time: null, caption: 'Iqama', minutesUntil: null };
      const iqama = times[prayer].iqama;
      return { mosque, distance, label, time: iqama, caption: 'Iqama', minutesUntil: timeToMinutes(iqama) - nowMin };
    });
  }, [mosques, timesById, prayer, now, isFriday, userLocation, calculateDistance]);

  // New list (search / sort change): back to the top
  const listKey = useMemo(() => mosques.map((m) => m.id).join('|'), [mosques]);
  useEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    setPos(0);
    lastIndexRef.current = 0;
  }, [listKey]);

  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);

  const onScroll = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const el = scrollerRef.current;
      if (!el) return;
      const p = Math.min(Math.max(el.scrollTop / ROW_H, 0), Math.max(rows.length - 1, 0));
      setPos(p);
      const idx = Math.round(p);
      if (idx !== lastIndexRef.current) {
        lastIndexRef.current = idx;
        // Tick on each detent (Android; iOS Safari has no vibration API)
        navigator.vibrate?.(6);
      }
    });
  }, [rows.length]);

  const scrollToIndex = useCallback(
    (i: number) => {
      const el = scrollerRef.current;
      if (!el) return;
      const clamped = Math.min(Math.max(i, 0), rows.length - 1);
      el.scrollTo({ top: clamped * ROW_H, behavior: reducedMotion ? 'auto' : 'smooth' });
    },
    [rows.length, reducedMotion]
  );

  const activeIndex = Math.round(pos);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); scrollToIndex(activeIndex + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); scrollToIndex(activeIndex - 1); }
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const r = rows[activeIndex];
      if (r) onDetail(r.mosque);
    }
  };

  if (rows.length === 0) return null;

  // Right panel interpolates between the row at/above the centre and the next one
  const i0 = Math.min(Math.floor(pos), rows.length - 1);
  const i1 = Math.min(i0 + 1, rows.length - 1);
  const t = i0 === i1 ? 0 : pos - i0;
  const r0 = rows[i0];
  const r1 = rows[i1];
  const active = rows[activeIndex];

  const chips: { key: PrayerKey; label: string }[] = [
    { key: 'next', label: 'Next' },
    { key: 'fajr', label: 'Fajr' },
    { key: 'dhuhr', label: isFriday ? 'Jumuah' : 'Dhuhr' },
    { key: 'asr', label: 'Asr' },
    { key: 'maghrib', label: 'Maghrib' },
    { key: 'isha', label: 'Isha' },
  ];

  // Text that fades as a whole when it differs (labels, countdowns)
  const fadePair = (a: string, b: string, className: string) =>
    a === b ? (
      <div className={className}>{a || ' '}</div>
    ) : (
      <div className={`grid ${className}`}>
        <span style={{ gridArea: '1 / 1', opacity: 1 - t }}>{a || ' '}</span>
        <span style={{ gridArea: '1 / 1', opacity: t }}>{b || ' '}</span>
      </div>
    );

  const timeA = r0.time ?? '—';
  const timeB = r1.time ?? '—';
  const passed0 = r0.minutesUntil !== null && r0.minutesUntil < 0;
  const passed1 = r1.minutesUntil !== null && r1.minutesUntil < 0;
  const timeOpacity = 1 - 0.55 * ((passed0 ? 1 - t : 0) + (passed1 ? t : 0));

  return (
    <div className="bg-white dark:bg-[#1C1C1E] rounded-2xl border border-gray-200/50 dark:border-white/[0.06] shadow-[0_1px_3px_rgba(0,0,0,0.06),0_8px_24px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3),0_8px_24px_rgba(0,0,0,0.2)] overflow-hidden">
      {/* Prayer chips */}
      <div className="flex gap-1.5 overflow-x-auto px-3 pt-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Prayer">
        {chips.map((c) => (
          <button
            key={c.key}
            role="tab"
            aria-selected={prayer === c.key}
            onClick={() => setPrayer(c.key)}
            className={`flex-shrink-0 px-3 py-1.5 rounded-full text-[13px] transition-colors active:scale-95 ${
              prayer === c.key
                ? 'bg-gray-900 text-white dark:bg-white dark:text-black'
                : 'bg-gray-100 text-gray-600 dark:bg-white/[0.08] dark:text-white/60'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="relative flex" style={{ height: ROW_H * VISIBLE }}>
        {/* Centre band, across both halves, ties the name to its time */}
        <div
          className="absolute inset-x-2 rounded-xl bg-gray-100 dark:bg-white/[0.06] pointer-events-none"
          style={{ top: PAD, height: ROW_H }}
          aria-hidden="true"
        />

        {/* Left: the drum */}
        <div
          ref={scrollerRef}
          onScroll={onScroll}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="listbox"
          aria-label="Masajid"
          aria-activedescendant={active ? `wheel-row-${active.mosque.id}` : undefined}
          className="relative flex-1 min-w-0 overflow-y-scroll overscroll-contain snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-xl"
          style={{
            paddingTop: PAD,
            paddingBottom: PAD,
            perspective: reducedMotion ? undefined : 600,
            WebkitMaskImage: 'linear-gradient(to bottom, transparent, black 30%, black 70%, transparent)',
            maskImage: 'linear-gradient(to bottom, transparent, black 30%, black 70%, transparent)',
          }}
        >
          {rows.map((r, i) => {
            const d = i - pos;
            const ad = Math.min(Math.abs(d), 3);
            const opacity = Math.max(0.2, 1 - ad * 0.32);
            const transform = reducedMotion
              ? undefined
              : `rotateX(${Math.max(-60, Math.min(60, -d * 20))}deg) scale(${1 - ad * 0.07})`;
            const isFav = favorites.has(r.mosque.id);
            return (
              <div
                key={r.mosque.id}
                id={`wheel-row-${r.mosque.id}`}
                role="option"
                aria-selected={i === activeIndex}
                aria-label={`${r.mosque.name}${r.time ? `, ${r.label} ${r.caption.toLowerCase()} ${r.time}` : ''}`}
                onClick={() => (i === activeIndex ? onDetail(r.mosque) : scrollToIndex(i))}
                className="snap-center flex flex-col justify-center pl-5 pr-2 cursor-pointer select-none"
                style={{ height: ROW_H, opacity, transform, transformOrigin: 'left center' }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {isFav && <Star className="w-3 h-3 flex-shrink-0 fill-yellow-400 text-yellow-400" strokeWidth={2} />}
                  <span className="text-[15px] font-semibold tracking-tight text-gray-900 dark:text-white truncate">
                    {r.mosque.name}
                  </span>
                </div>
                {r.distance !== null && (
                  <span className="text-[11px] text-gray-500 dark:text-white/45">{r.distance.toFixed(1)} mi</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Right: fixed panel; values follow the scroll position */}
        <div className="relative w-[44%] flex-shrink-0 pr-4 pointer-events-none" aria-live="polite">
          {/* Prayer + caption sit just above the band */}
          <div className="absolute right-4 left-0 text-right" style={{ bottom: PAD + ROW_H + 2 }}>
            {fadePair(
              `${r0.label} · ${r0.caption}`,
              `${r1.label} · ${r1.caption}`,
              'text-[11px] uppercase tracking-widest text-gray-500 dark:text-white/50 font-medium'
            )}
          </div>
          {/* The time sits on the band */}
          <div
            className="absolute right-4 left-0 flex items-center justify-end"
            style={{ top: PAD, height: ROW_H, opacity: timeOpacity }}
          >
            <span className="text-[30px] leading-none font-bold tracking-tight text-gray-900 dark:text-white tabular-nums">
              <RollingText a={timeA} b={timeB} t={t} motion={!reducedMotion} />
            </span>
            <span className="sr-only">{active?.time ?? 'Not offered'}</span>
          </div>
          {/* Countdown just below the band */}
          <div className="absolute right-4 left-0 text-right" style={{ top: PAD + ROW_H + 4 }}>
            {fadePair(
              r0.time ? formatCountdown(r0.minutesUntil) : 'Not offered',
              r1.time ? formatCountdown(r1.minutesUntil) : 'Not offered',
              'text-[12px] text-gray-500 dark:text-white/45'
            )}
          </div>
        </div>
      </div>

      <div className="px-4 pb-3 pt-1 text-[11px] text-gray-400 dark:text-white/30 text-center">
        Spin to compare · tap the centre row for details
      </div>
    </div>
  );
}
