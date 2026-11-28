import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Star, Search, X, History } from 'lucide-react';
import type { Mosque } from '../App';
import { calculateIqamaTimes, getNextPrayer, type CalculatedIqamaTimes } from '../utils/iqamaCalculator';
import { timeToMinutes } from '../utils/prayerTimes';
import { rankMasjidMatches, words } from '../utils/masjidMatch';
import { recordVisit } from '../utils/smartRecents';
import { getAutoAnnouncements, shortAnnouncement } from '../utils/scheduledChangeAnnouncer';

/**
 * Experimental mobile "wheel" view of the masjid list (Beta).
 *
 * Left: a fixed panel with the centred masjid's prayer and iqama time. Right:
 * masjid names on a snapping, picker-style drum, under the thumb. The panel crossfades continuously
 * with the scroll position (halfway between two rows, both values sit at ~50%),
 * and only characters that actually differ between the two times move, so
 * masajid that share a time don't flicker.
 *
 * Fed the same filtered/sorted list as the card list (smart recents already on
 * top), which it does not replace.
 */

const ROW_H = 60; // px per row: room for a name on two lines plus the distance
const VISIBLE = 5; // odd, so one row sits on the centre line
const PAD = ((VISIBLE - 1) / 2) * ROW_H;

type PrayerKey = 'next' | 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

/**
 * Per-prayer accents. The gradients are the same ones the header title uses for
 * each prayer window (usePrayerTheme), so the wheel reads as part of the brand.
 */
interface Accent {
  text: string; // gradient text (use with bg-gradient-to-r bg-clip-text text-transparent)
  band: string; // centre band tint
  bar: string; // accent bar on the band's left edge
  chip: string; // selected chip
}
const ACCENTS: Record<string, Accent> = {
  Fajr: {
    text: 'from-blue-500 via-purple-400 to-rose-400 dark:from-blue-400 dark:via-purple-300 dark:to-rose-300',
    band: 'bg-gradient-to-r from-blue-500/[0.12] to-rose-400/[0.10] dark:from-blue-400/[0.16] dark:to-rose-300/[0.10]',
    bar: 'bg-gradient-to-b from-blue-500 to-rose-400',
    chip: 'bg-gradient-to-r from-blue-500 to-purple-500 text-white',
  },
  Dhuhr: {
    text: 'from-amber-600 via-yellow-600 to-orange-500 dark:from-amber-400 dark:via-yellow-400 dark:to-orange-300',
    band: 'bg-gradient-to-r from-amber-500/[0.14] to-orange-400/[0.08] dark:from-amber-400/[0.16] dark:to-orange-300/[0.08]',
    bar: 'bg-gradient-to-b from-amber-500 to-orange-500',
    chip: 'bg-gradient-to-r from-amber-500 to-orange-500 text-white',
  },
  Jumuah: {
    text: 'from-emerald-600 to-teal-500 dark:from-emerald-400 dark:to-teal-300',
    band: 'bg-gradient-to-r from-emerald-500/[0.14] to-teal-500/[0.08] dark:from-emerald-400/[0.16] dark:to-teal-300/[0.08]',
    bar: 'bg-gradient-to-b from-emerald-500 to-teal-600',
    chip: 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white',
  },
  Asr: {
    text: 'from-amber-600 via-orange-500 to-yellow-600 dark:from-amber-400 dark:via-orange-400 dark:to-yellow-300',
    band: 'bg-gradient-to-r from-orange-500/[0.14] to-yellow-500/[0.08] dark:from-orange-400/[0.16] dark:to-yellow-300/[0.08]',
    bar: 'bg-gradient-to-b from-orange-500 to-amber-500',
    chip: 'bg-gradient-to-r from-orange-500 to-amber-500 text-white',
  },
  Maghrib: {
    text: 'from-orange-500 via-rose-500 to-purple-500 dark:from-orange-400 dark:via-rose-400 dark:to-purple-400',
    band: 'bg-gradient-to-r from-rose-500/[0.14] to-purple-500/[0.08] dark:from-rose-400/[0.16] dark:to-purple-400/[0.08]',
    bar: 'bg-gradient-to-b from-orange-500 via-rose-500 to-purple-500',
    chip: 'bg-gradient-to-r from-rose-500 to-purple-500 text-white',
  },
  Isha: {
    text: 'from-indigo-500 via-blue-500 to-violet-500 dark:from-indigo-300 dark:via-blue-300 dark:to-violet-300',
    band: 'bg-gradient-to-r from-indigo-500/[0.14] to-violet-500/[0.08] dark:from-indigo-400/[0.18] dark:to-violet-400/[0.08]',
    bar: 'bg-gradient-to-b from-indigo-500 to-violet-500',
    chip: 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white',
  },
};
const NEUTRAL: Accent = {
  text: 'from-gray-700 to-gray-500 dark:from-white/80 dark:to-white/60',
  band: 'bg-gray-100 dark:bg-white/[0.06]',
  bar: 'bg-gray-300 dark:bg-white/20',
  chip: 'bg-gray-900 text-white dark:bg-white dark:text-black',
};
const accentFor = (label: string) => ACCENTS[label] ?? NEUTRAL;

/** Countdown colour: the closer the iqama, the warmer */
function countdownClass(mins: number | null, hasTime: boolean): string {
  if (!hasTime || mins === null || mins < 0) return 'text-gray-400 dark:text-white/35';
  if (mins <= 15) return 'text-rose-600 dark:text-rose-400 font-semibold';
  if (mins <= 60) return 'text-amber-600 dark:text-amber-400 font-medium';
  return 'text-emerald-700 dark:text-emerald-400/90';
}

/** "6:10 AM" → ["6:10", "AM"] */
function splitTime(time: string | null): [string, string] {
  if (!time) return ['—', ''];
  const m = time.match(/^(.*?)\s*(AM|PM)$/i);
  return m ? [m[1], m[2].toUpperCase()] : [time, ''];
}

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
  /** "Tomorrow: Isha → 7:30 PM" when one of this masjid's times changes tomorrow */
  tomorrow?: string | null;
}

interface MasjidWheelViewProps {
  mosques: Mosque[];
  favorites: Set<string>;
  userLocation: { lat: number; lng: number } | null;
  calculateDistance: (lat1: number, lng1: number, lat2: number, lng2: number) => number;
  onDetail: (mosque: Mosque) => void;
  /** Smart recents, already placed first in `mosques` */
  recentIds: string[];
  onClearRecents: () => void;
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

export function MasjidWheelView({ mosques, favorites, userLocation, calculateDistance, onDetail, recentIds, onClearRecents }: MasjidWheelViewProps) {
  const reducedMotion = usePrefersReducedMotion();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastIndexRef = useRef(0);
  const [pos, setPos] = useState(0); // fractional row index at the centre line
  const [prayer, setPrayer] = useState<PrayerKey>('next');
  const [now, setNow] = useState(() => new Date());
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const blurTimerRef = useRef<number | null>(null);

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

  const recentSet = useMemo(() => new Set(recentIds), [recentIds]);
  const ordered = mosques;

  const rows: Row[] = useMemo(() => {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return ordered.map((mosque) => ({ ...rowFor(mosque, nowMin), tomorrow: tomorrowNote(mosque) }));

    function tomorrowNote(mosque: Mosque): string | null {
      const changes = getAutoAnnouncements(mosque.scheduledTimeChanges);
      if (!changes.length) return null;
      // Prefer the prayer the wheel is showing
      const shown = prayer === 'next' ? null : prayer === 'dhuhr' && isFriday ? 'jumuah' : prayer;
      const pick = changes.find((c) => c.prayer === shown) ?? changes[0];
      return shortAnnouncement(pick) + (changes.length > 1 ? ` +${changes.length - 1}` : '');
    }

    function rowFor(mosque: Mosque, nowMin: number): Row {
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
    }
  }, [ordered, timesById, prayer, now, isFriday, userLocation, calculateDistance]);

  // New list (search / sort change): back to the top
  const listKey = useMemo(() => ordered.map((m) => m.id).join('|'), [ordered]);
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

  // Find-a-masjid: ranked fuzzy matches over the wheel's own rows
  const matches = useMemo(
    () => rankMasjidMatches(query, rows.map((r) => ({ name: r.mosque.name, address: r.mosque.address })), 6),
    [query, rows]
  );
  useEffect(() => setHighlight(0), [query]);
  const showSuggestions = searchOpen && query.trim().length > 0;

  // A "pick" = opening a masjid's details or choosing it from search
  const remember = (r: Row | undefined) => {
    if (r) recordVisit(r.mosque.id, r.time ? r.label.toLowerCase() : null);
  };
  const openDetail = (r: Row) => {
    remember(r);
    onDetail(r.mosque);
  };

  const selectMatch = (index: number) => {
    remember(rows[index]);
    setQuery('');
    setSearchOpen(false);
    inputRef.current?.blur(); // drops the keyboard so the wheel is in view
    // Jump straight there: a smooth scroll on a snapping list is unreliable in iOS
    // Safari, especially while the keyboard is closing and the page is resizing.
    const el = scrollerRef.current;
    if (el) {
      el.scrollTop = Math.min(Math.max(index, 0), rows.length - 1) * ROW_H;
      setPos(index);
      lastIndexRef.current = index;
    }
    window.setTimeout(() => rootRef.current?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' }), 250);
  };
  useEffect(() => () => { if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current); }, []);
  const openSearch = () => {
    if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
    setSearchOpen(true);
  };
  // iOS Safari blurs the input before the tap on a suggestion arrives (preventDefault on
  // pointerdown doesn't stop it there), so close a moment later instead of straight away.
  const closeSearchSoon = () => {
    if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
    blurTimerRef.current = window.setTimeout(() => setSearchOpen(false), 200);
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight((h) => Math.min(h + 1, matches.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const m = matches[highlight] ?? matches[0];
      if (m) selectMatch(m.index);
    } else if (e.key === 'Escape') {
      if (query) setQuery('');
      else inputRef.current?.blur();
    }
  };

  /** Bold the words of a name that the query matched */
  const highlightName = (name: string, matched: Set<string>) =>
    name.split(/([A-Za-z0-9\u00C0-\u024F’']+)/).map((part, k) => {
      const w = words(part)[0];
      return w && matched.has(w) ? (
        <span key={k} className="font-semibold text-gray-900 dark:text-white">{part}</span>
      ) : (
        <span key={k}>{part}</span>
      );
    });

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); scrollToIndex(activeIndex + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); scrollToIndex(activeIndex - 1); }
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const r = rows[activeIndex];
      if (r) openDetail(r);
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
  const fadePair = (a: React.ReactNode, b: React.ReactNode, same: boolean, className: string) =>
    same ? (
      <div className={className}>{a}</div>
    ) : (
      <div className={`grid ${className}`}>
        <span style={{ gridArea: '1 / 1', opacity: 1 - t }}>{a}</span>
        <span style={{ gridArea: '1 / 1', opacity: t }}>{b}</span>
      </div>
    );

  const a0 = accentFor(r0.label);
  const a1 = accentFor(r1.label);
  const [digitsA, merA] = splitTime(r0.time);
  const [digitsB, merB] = splitTime(r1.time);
  const passed0 = r0.minutesUntil !== null && r0.minutesUntil < 0;
  const passed1 = r1.minutesUntil !== null && r1.minutesUntil < 0;
  const timeOpacity = 1 - 0.55 * ((passed0 ? 1 - t : 0) + (passed1 ? t : 0));
  const countdown = (r: Row) => (
    <span className={countdownClass(r.minutesUntil, !!r.time)}>{r.time ? formatCountdown(r.minutesUntil) : 'Not offered'}</span>
  );
  const prayerName = (r: Row, a: Accent) => (
    <span className="inline-flex items-baseline justify-end gap-1.5">
      <span className={`text-[22px] leading-tight font-bold tracking-tight bg-gradient-to-r ${a.text} bg-clip-text text-transparent`}>
        {r.label}
      </span>
      <span className="text-[10px] uppercase tracking-widest text-gray-400 dark:text-white/40 font-medium">{r.caption}</span>
    </span>
  );
  const chipAccent = prayer === 'next' ? NEUTRAL : accentFor(prayer === 'dhuhr' && isFriday ? 'Jumuah' : prayer.charAt(0).toUpperCase() + prayer.slice(1));

  return (
    <div ref={rootRef} className="scroll-mt-24 bg-white dark:bg-[#1C1C1E] rounded-2xl border border-gray-200/50 dark:border-white/[0.06] shadow-[0_1px_3px_rgba(0,0,0,0.06),0_8px_24px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3),0_8px_24px_rgba(0,0,0,0.2)] overflow-hidden">
      {/* Find a masjid — spins the wheel to it */}
      <div className="relative px-3 pt-3">
        <div className="flex items-center gap-2 h-10 px-3 rounded-xl bg-gray-100 dark:bg-white/[0.08] focus-within:ring-2 focus-within:ring-blue-500/40">
          <Search className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-white/40" strokeWidth={2} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => { setQuery(e.target.value); openSearch(); }}
            onFocus={openSearch}
            onBlur={closeSearchSoon}
            onKeyDown={onSearchKeyDown}
            placeholder="Find a masjid…"
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            role="combobox"
            aria-label="Find a masjid"
            aria-expanded={showSuggestions}
            aria-controls="wheel-suggestions"
            aria-activedescendant={showSuggestions && matches[highlight] ? `wheel-sugg-${highlight}` : undefined}
            // 16px keeps iOS Safari from zooming in on focus
            className="flex-1 min-w-0 bg-transparent text-[16px] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/35 outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setQuery(''); inputRef.current?.focus(); }}
              className="w-6 h-6 -mr-1 flex items-center justify-center rounded-full bg-gray-300/80 dark:bg-white/20 text-white dark:text-white/80"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" strokeWidth={2.5} />
            </button>
          )}
        </div>

        {showSuggestions && (
          <div
            id="wheel-suggestions"
            role="listbox"
            aria-label="Matching masajid"
            className="absolute left-3 right-3 top-full mt-1.5 z-30 rounded-xl overflow-hidden bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-xl border border-gray-200/70 dark:border-white/[0.1] shadow-[0_8px_32px_rgba(0,0,0,0.14)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.5)]"
          >
            {matches.length === 0 ? (
              <div className="px-4 py-3 text-[13px] text-gray-500 dark:text-white/45">No masjid matches “{query.trim()}”</div>
            ) : (
              matches.map((m, k) => {
                const r = rows[m.index];
                return (
                  <button
                    key={r.mosque.id}
                    id={`wheel-sugg-${k}`}
                    role="option"
                    aria-selected={k === highlight}
                    onPointerDown={(e) => e.preventDefault()} // keep focus so the tap lands (desktop)
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectMatch(m.index)}
                    onMouseEnter={() => setHighlight(k)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                      k === highlight ? 'bg-gray-100 dark:bg-white/[0.08]' : ''
                    } ${k > 0 ? 'border-t border-gray-100 dark:border-white/[0.05]' : ''}`}
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] text-gray-600 dark:text-white/65 truncate">
                        {highlightName(r.mosque.name, m.matchedWords)}
                      </div>
                      {r.distance !== null && (
                        <div className="text-[11px] text-gray-400 dark:text-white/35">{r.distance.toFixed(1)} mi</div>
                      )}
                    </div>
                    {r.time && (
                      <div className="flex-shrink-0 text-right">
                        <div className={`text-[10px] uppercase tracking-wider font-semibold bg-gradient-to-r ${accentFor(r.label).text} bg-clip-text text-transparent`}>
                          {r.label}
                        </div>
                        <div className="text-[13px] font-semibold text-gray-900 dark:text-white tabular-nums">{r.time}</div>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Prayer chips */}
      <div className="flex gap-1.5 overflow-x-auto px-3 pt-2.5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Prayer">
        {chips.map((c) => (
          <button
            key={c.key}
            role="tab"
            aria-selected={prayer === c.key}
            onClick={() => setPrayer(c.key)}
            className={`flex-shrink-0 px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors active:scale-95 ${
              prayer === c.key
                ? `${chipAccent.chip} shadow-sm`
                : 'bg-gray-100 text-gray-600 dark:bg-white/[0.08] dark:text-white/60'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="relative flex" style={{ height: ROW_H * VISIBLE }}>
        {/* Centre band, across both halves, tinted with the prayer's colour.
            Two layers so the tint crossfades with the scroll like the values do. */}
        {[{ a: a0, o: 1 - t }, { a: a1, o: t }].map(({ a, o }, k) => (
          <div
            key={k}
            className={`absolute inset-x-2 rounded-xl overflow-hidden pointer-events-none ${a.band}`}
            style={{ top: PAD, height: ROW_H, opacity: o }}
            aria-hidden="true"
          >
            <div className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-full ${a.bar}`} />
          </div>
        ))}

        {/* Left: fixed panel; values follow the scroll position */}
        <div className="relative w-[44%] flex-shrink-0 pl-5 pointer-events-none" aria-live="polite">
          {/* Prayer name (in its colour) just above the band */}
          <div className="absolute left-5 right-0 text-left" style={{ bottom: PAD + ROW_H + 2 }}>
            {fadePair(
              prayerName(r0, a0),
              prayerName(r1, a1),
              r0.label === r1.label && r0.caption === r1.caption,
              'justify-items-start'
            )}
          </div>
          {/* The time sits on the band: big digits, small AM/PM */}
          <div
            className="absolute left-5 right-0 flex items-baseline justify-start gap-1"
            style={{ top: PAD, height: ROW_H, paddingTop: 7, opacity: timeOpacity }}
          >
            <span className="text-[34px] leading-none font-bold tracking-tight text-gray-900 dark:text-white tabular-nums">
              <RollingText a={digitsA} b={digitsB} t={t} motion={!reducedMotion} />
            </span>
            <span className="text-[14px] font-semibold text-gray-500 dark:text-white/60">
              <RollingText a={merA} b={merB} t={t} motion={!reducedMotion} />
            </span>
            <span className="sr-only">{active?.time ?? 'Not offered'}</span>
          </div>
          {/* Countdown just below the band, coloured by urgency */}
          <div className="absolute left-5 right-0 text-left" style={{ top: PAD + ROW_H + 4 }}>
            {fadePair(
              countdown(r0),
              countdown(r1),
              countdownClass(r0.minutesUntil, !!r0.time) === countdownClass(r1.minutesUntil, !!r1.time) &&
                (r0.time ? formatCountdown(r0.minutesUntil) : '') === (r1.time ? formatCountdown(r1.minutesUntil) : ''),
              'text-[12px] justify-items-start'
            )}
          </div>
          {/* Heads-up the day before one of the centred masjid's times changes */}
          {(r0.tomorrow || r1.tomorrow) && (
            <div className="absolute left-5 right-0 text-left" style={{ top: PAD + ROW_H + 24 }}>
              {fadePair(
                r0.tomorrow ? <span className="text-amber-600 dark:text-amber-400">{r0.tomorrow}</span> : <span />,
                r1.tomorrow ? <span className="text-amber-600 dark:text-amber-400">{r1.tomorrow}</span> : <span />,
                r0.tomorrow === r1.tomorrow,
                'text-[11px] leading-snug font-medium justify-items-start'
              )}
            </div>
          )}
        </div>
        {/* Right: the drum, under the thumb */}
        <div
          ref={scrollerRef}
          onScroll={onScroll}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="listbox"
          aria-label="Masajid"
          aria-activedescendant={active ? `wheel-row-${active.mosque.id}` : undefined}
          className="relative flex-1 min-w-0 overflow-y-scroll overflow-x-hidden touch-pan-y overscroll-contain snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-xl"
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
            const centred = Math.max(0, 1 - Math.abs(d)); // 1 on the band, 0 one row away
            const opacity = Math.max(0.2, 1 - ad * 0.32);
            const transform = reducedMotion
              ? undefined
              : `rotateX(${Math.max(-60, Math.min(60, -d * 20))}deg) scale(${1 - ad * 0.07 + centred * 0.04})`;
            const isFav = favorites.has(r.mosque.id);
            return (
              <div
                key={r.mosque.id}
                id={`wheel-row-${r.mosque.id}`}
                role="option"
                aria-selected={i === activeIndex}
                aria-label={`${r.mosque.name}${r.time ? `, ${r.label} ${r.caption.toLowerCase()} ${r.time}` : ''}`}
                onClick={() => (i === activeIndex ? openDetail(r) : scrollToIndex(i))}
                className="snap-center flex flex-col justify-center pl-2 pr-4 cursor-pointer select-none"
                style={{ height: ROW_H, opacity, transform, transformOrigin: 'left center' }}
              >
                <div className="flex items-start gap-1.5 min-w-0">
                  {isFav ? (
                    <Star className="w-3 h-3 mt-[3px] flex-shrink-0 fill-yellow-400 text-yellow-400" strokeWidth={2} />
                  ) : recentSet.has(r.mosque.id) ? (
                    <History className="w-3 h-3 mt-[3px] flex-shrink-0 text-blue-500 dark:text-blue-400" strokeWidth={2.25} aria-label="Recent" />
                  ) : null}
                  <span
                    className={`text-[15px] leading-[1.15] tracking-tight line-clamp-2 break-words ${i === activeIndex ? 'font-bold text-gray-900 dark:text-white' : 'font-semibold text-gray-700 dark:text-white/80'}`}
                  >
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

      </div>

      <div className="px-4 pb-3 pt-1 text-[11px] text-gray-400 dark:text-white/30 text-center">
        Spin the names to compare · tap the centre row for details
        {recentIds.length > 0 && (
          <>
            {' · '}
            <button
              onClick={onClearRecents}
              className="underline underline-offset-2 hover:text-gray-600 dark:hover:text-white/60"
            >
              Clear recents
            </button>
          </>
        )}
      </div>
    </div>
  );
}
