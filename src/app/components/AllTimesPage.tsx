import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Link2, Loader, LocateFixed, Printer, Share2 } from 'lucide-react';
import { toast } from 'sonner@2.0.3';
import { API_URL, SITE_URL } from '../utils/api';
import { publicAnonKey } from '../utils/supabase/info';
import type { Mosque } from '../App';
import {
  REGIONS, VIEWS, buildAllTimes, columnsFor, distancesFrom, isRegionKey, isViewKey, listedIn, regionLabel, regionOf,
  renderAllTimesImage, rowsFor, sheetDate, sheetNotes, sheetPath, sheetTitle, sheetUrl,
  type LatLng, type RegionKey, type SortKey, type ViewKey,
} from '../utils/allTimes';
import { jumuahMeta } from '../content/jumuahMeta';
import { cachedLocation, locationAlreadyAllowed, requestLocation } from '../utils/userLocation';

interface AllTimesPageProps {
  onBack: () => void;
}

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const miles = (d: number) => (d < 0.1 ? '<0.1' : d < 10 ? d.toFixed(1) : String(Math.round(d)));

/** "6:00 AM" → the time at full size with a small, muted AM/PM, so the numbers are what the eye lands on. */
function Time({ t }: { t: string }) {
  const i = t.lastIndexOf(' ');
  if (i < 0) return <>{t}</>;
  return (
    <>
      {t.slice(0, i)}
      <span className="ml-[3px] text-[9px] sm:text-[10px] font-medium uppercase tracking-wide text-gray-400 dark:text-white/35 print:text-gray-500">
        {t.slice(i + 1)}
      </span>
    </>
  );
}

// A faint eight-pointed star (khatam) tile for the header band — a quiet nod to Islamic geometry.
const STAR_TILE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'%3E%3Cg fill='none' stroke='white' stroke-opacity='.1'%3E%3Crect x='15' y='15' width='26' height='26'/%3E%3Crect x='15' y='15' width='26' height='26' transform='rotate(45 28 28)'/%3E%3Ccircle cx='28' cy='28' r='3'/%3E%3C/g%3E%3C/svg%3E\")";

/** ?region=orlando in the address bar, if it names a real region. */
function regionFromUrl(): RegionKey | null {
  try {
    const v = new URLSearchParams(window.location.search).get('region');
    return isRegionKey(v) ? v : null;
  } catch {
    return null;
  }
}

/** /jumuah, or ?show=fajr on /prayer-times. */
function viewFromUrl(): ViewKey {
  if (/^\/jumuah\/?$/i.test(window.location.pathname)) return 'jumuah';
  const v = new URLSearchParams(window.location.search).get('show');
  return isViewKey(v) ? v : 'all';
}

/**
 * /prayer-times — every masjid's iqama times for TODAY in one table, to print
 * or to save/share as a picture (for a phone's photos, WhatsApp, a fridge).
 * Split by region (Tampa Bay / Orlando), sortable by distance or A–Z, and
 * narrowed to a single prayer if wanted. /jumuah opens on just Jumuah.
 */
export function AllTimesPage({ onBack }: AllTimesPageProps) {
  const [mosques, setMosques] = useState<Mosque[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<null | 'save' | 'share'>(null);
  const [canShareFiles, setCanShareFiles] = useState(false);

  // Where the visitor is — only if they've allowed it. Never prompts on its own.
  const [loc, setLoc] = useState<LatLng | null>(() => cachedLocation());
  const [locStatus, setLocStatus] = useState<'idle' | 'asking' | 'denied'>('idle');

  // A region in the link, or a choice the visitor made, wins over the automatic pick.
  const [urlRegion] = useState(regionFromUrl);
  const [region, setRegion] = useState<RegionKey>(() => urlRegion ?? (loc ? regionOf(loc.lat, loc.lng) : 'tampa'));
  const regionChosen = useRef(urlRegion !== null);
  const [sort, setSort] = useState<SortKey>(() => (loc ? 'distance' : 'name'));
  const sortChosen = useRef(false);
  const [view, setView] = useState<ViewKey>(viewFromUrl);
  const single = view !== 'all';
  const columns = columnsFor(view);
  const viewName = VIEWS.find((v) => v.key === view)!.label;
  const heading = view === 'jumuah' ? 'Jumuah Times' : single ? `Today's ${viewName} Iqama` : "Today's Iqama Times";

  useEffect(() => {
    document.title = view === 'jumuah'
      ? jumuahMeta(regionLabel(region)).title
      : `${heading} — Tampa Bay & Orlando Masjids | Daimun`;
  }, [heading, view, region]);

  useEffect(() => {
    // Share-sheet with a picture is a phone feature; only offer it where it works.
    try {
      const probe = new File([''], 'x.png', { type: 'image/png' });
      setCanShareFiles(typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] }));
    } catch {
      setCanShareFiles(false);
    }
  }, []);

  // Paper is white: drop dark mode while the print dialog is up, then restore it.
  useEffect(() => {
    const root = document.documentElement;
    let wasDark = false;
    const before = () => { wasDark = root.classList.contains('dark'); root.classList.remove('dark'); };
    const after = () => { if (wasDark) root.classList.add('dark'); wasDark = false; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      after();
    };
  }, []);

  // Permission already given in an earlier visit → read it quietly.
  useEffect(() => {
    if (loc) return;
    let cancelled = false;
    (async () => {
      if (!(await locationAlreadyAllowed())) return;
      const r = await requestLocation();
      if (!cancelled && r.ok) setLoc(r.at);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When a location turns up, point the page at the visitor's own area — unless they've already chosen.
  useEffect(() => {
    if (!loc) return;
    if (!regionChosen.current) setRegion(regionOf(loc.lat, loc.lng));
    if (!sortChosen.current) setSort('distance');
  }, [loc]);

  // The sheet is always today's, and always current: it moves to the new day at midnight and
  // reloads the times when someone comes back to a page that has been sitting open — so a
  // picture saved from here never carries yesterday's date or out-of-date times.
  const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const [date, setDate] = useState(startOfToday);
  const lastLoaded = useRef(0);

  const loadMosques = useCallback(async (isRefresh = false) => {
    try {
      const res = await fetch(`${API_URL}/mosques`, {
        headers: { apikey: publicAnonKey, Authorization: `Bearer ${publicAnonKey}` },
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      lastLoaded.current = Date.now();
      setMosques(data.mosques || []);
      setError(false);
    } catch {
      // A failed refresh keeps showing the last good times rather than an error.
      if (!isRefresh) setError(true);
    }
  }, []);

  useEffect(() => { loadMosques(); }, [loadMosques]);

  useEffect(() => {
    const STALE_MS = 10 * 60 * 1000;
    const check = () => {
      const now = startOfToday();
      setDate((prev) => (isoDay(prev) === isoDay(now) ? prev : now));
      if (document.visibilityState === 'visible' && Date.now() - lastLoaded.current > STALE_MS) loadMosques(true);
    };
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [loadMosques]);

  // A new day brings new times (scheduled changes taking effect), so reload them too.
  const firstDay = useRef(isoDay(date));
  useEffect(() => {
    if (isoDay(date) !== firstDay.current) { firstDay.current = isoDay(date); loadMosques(true); }
  }, [date, loadMosques]);

  const model = useMemo(() => (mosques ? buildAllTimes(mosques, sheetDate(view, date)) : null), [mosques, date, view]);
  const eyebrow = isoDay(sheetDate(view, date)) === isoDay(date) ? 'Today' : 'This Friday';
  const distances = useMemo(() => (model ? distancesFrom(model.rows, loc) : new Map<string, number>()), [model, loc]);
  const rows = useMemo(() => (model ? rowsFor(model, region, sort, distances, view) : []), [model, region, sort, distances, view]);
  const counts = useMemo(
    () => Object.fromEntries(REGIONS.map((r) => [r.key, model ? listedIn(model, r.key, view).length : 0])) as Record<RegionKey, number>,
    [model, view],
  );

  const filename = `daimun-${single ? view : 'iqama'}-times-${region}-${isoDay(sheetDate(view, date))}.png`;

  // Keep the address bar on what's showing, so copying it from the browser works too
  const showInUrl = (r: RegionKey | null, v: ViewKey) =>
    window.history.replaceState(window.history.state, '', sheetPath(r, v));

  const chooseRegion = (key: RegionKey) => {
    regionChosen.current = true;
    setRegion(key);
    showInUrl(key, view);
  };

  const chooseView = (key: ViewKey) => {
    setView(key);
    showInUrl(regionChosen.current ? region : null, key);
  };

  // Always names the region, so whoever opens it sees the same list
  const copyLink = async () => {
    const link = `${SITE_URL}${sheetPath(region, view)}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link copied', { description: sheetTitle(region, view) });
    } catch {
      toast.error("Couldn't copy the link", { description: link });
    }
  };

  const chooseSort = useCallback(async (key: SortKey) => {
    sortChosen.current = true;
    if (key === 'name') return setSort('name');
    if (loc) return setSort('distance');
    // Nearest needs a location, and asking is the visitor's own tap.
    setLocStatus('asking');
    const r = await requestLocation();
    if (r.ok) {
      setLoc(r.at);
      setLocStatus('idle');
      setSort('distance');
    } else {
      setLocStatus(r.denied ? 'denied' : 'idle');
      if (!r.denied) toast.error("Couldn't get your location", { description: 'Try again, or sort A–Z.' });
    }
  }, [loc]);

  const makeImage = async () => {
    if (!model) throw new Error('Times are still loading.');
    return renderAllTimesImage({
      show: view,
      eyebrow,
      title: sheetTitle(region, view),
      url: sheetUrl(region, view),
      dateLabel: model.dateLabel,
      hijriLabel: model.hijriLabel,
      rows,
    });
  };

  const saveImage = async () => {
    setBusy('save');
    try {
      const url = URL.createObjectURL(await makeImage());
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success('Image saved');
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the image');
    } finally {
      setBusy(null);
    }
  };

  const shareImage = async () => {
    setBusy('share');
    try {
      const file = new File([await makeImage()], filename, { type: 'image/png' });
      await navigator.share({ files: [file], title: sheetTitle(region, view) });
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast.error('Could not share the image');
    } finally {
      setBusy(null);
    }
  };

  const actionBtn =
    'flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium active:scale-[0.98] transition-transform disabled:opacity-50';
  const chip = (on: boolean) =>
    `inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm border transition-colors active:scale-[0.98] disabled:opacity-60 ${
      on
        ? 'bg-emerald-600 text-white border-transparent font-medium shadow-sm'
        : 'bg-white/80 dark:bg-white/[0.06] text-gray-700 dark:text-white/70 border-black/10 dark:border-white/[0.12] hover:bg-white dark:hover:bg-white/[0.1]'
    }`;

  // The sheet's surfaces: warm paper tones in light mode. The pinned name cell needs its own solid colour per row.
  const PAPER = 'bg-white dark:bg-[#1C1C1C] print:bg-white';
  const BAND = 'bg-[#F6F1E7] dark:bg-[#252528] print:bg-[#F6F1E7]';
  const GRID = 'border-l border-[#E8DFCE] dark:border-white/[0.06] print:border-gray-200';

  return (
    <div className="min-h-screen bg-[#EDE5D8] dark:bg-[#0A0A0A]">
      {/* Screen-only header: title + region switch stay in view while scrolling */}
      <div className="print:hidden sticky top-0 z-10 bg-[#EDE5D8]/90 dark:bg-[#0A0A0A]/90 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.06]">
        <div className="max-w-4xl mx-auto px-4 pt-3 pb-3 space-y-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              aria-label="Back"
              className="p-2 -ml-2 hover:bg-black/5 dark:hover:bg-white/[0.08] rounded-xl transition-colors active:scale-95"
            >
              <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-white/80" />
            </button>
            <div className="flex-1 min-w-0">
              <h1 className="text-gray-900 dark:text-white truncate">{heading}</h1>
              <p className="text-xs text-gray-500 dark:text-white/40 truncate">
                {view === 'jumuah' ? 'Every masjid, one list — khutbah times' : 'Every masjid, one list — current times'}
              </p>
            </div>
            <span className="text-lg font-bold tracking-tight text-amber-500">Dāimūn</span>
          </div>

          <div
            role="tablist"
            aria-label="Region"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/[0.07] dark:bg-white/[0.08]"
          >
            {REGIONS.map((r) => {
              const on = region === r.key;
              return (
                <button
                  key={r.key}
                  role="tab"
                  aria-selected={on}
                  onClick={() => chooseRegion(r.key)}
                  className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm transition-all ${
                    on
                      ? 'bg-white dark:bg-[#2A2A2E] text-gray-900 dark:text-white font-semibold shadow-sm'
                      : 'text-gray-600 dark:text-white/55 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {r.label}
                  <span className={`text-xs tabular-nums ${on ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400 dark:text-white/30'}`}>
                    {model ? counts[r.key] : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Controls — screen only */}
      <div className="print:hidden max-w-4xl mx-auto px-4 pt-4 pb-3 space-y-3">
        <div className="-mx-4 px-4 flex items-center gap-2 overflow-x-auto hide-scrollbar" role="group" aria-label="Show">
          {VIEWS.map((v) => (
            <button key={v.key} onClick={() => chooseView(v.key)} aria-pressed={view === v.key} className={`${chip(view === v.key)} shrink-0`}>
              {v.label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Sort masjids">
            <span className="text-xs text-gray-500 dark:text-white/40 mr-0.5">Sort</span>
            <button
              onClick={() => chooseSort('distance')}
              aria-pressed={sort === 'distance' && !!loc}
              disabled={locStatus === 'asking'}
              className={chip(sort === 'distance' && !!loc)}
            >
              {locStatus === 'asking' ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
              Nearest
            </button>
            <button onClick={() => chooseSort('name')} aria-pressed={sort === 'name' || !loc} className={chip(sort === 'name' || !loc)}>
              A–Z
            </button>
          </div>

          <div className="grid grid-cols-2 w-full sm:flex sm:w-auto items-center gap-2 *:justify-center">
            <button
              onClick={saveImage}
              disabled={!model || busy !== null}
              className={`${actionBtn} bg-gray-900 dark:bg-white text-white dark:text-gray-900 shadow-sm`}
            >
              {busy === 'save' ? <Loader className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Save image
            </button>
            {canShareFiles && (
              <button
                onClick={shareImage}
                disabled={!model || busy !== null}
                className={`${actionBtn} bg-white/80 dark:bg-white/[0.08] text-gray-800 dark:text-white border border-black/10 dark:border-white/[0.1]`}
              >
                {busy === 'share' ? <Loader className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                Share
              </button>
            )}
            <button
              onClick={copyLink}
              className={`${actionBtn} bg-white/80 dark:bg-white/[0.08] text-gray-800 dark:text-white border border-black/10 dark:border-white/[0.1]`}
            >
              <Link2 className="w-4 h-4" />
              Copy link
            </button>
            <button
              onClick={() => window.print()}
              disabled={!model}
              className={`${actionBtn} bg-white/80 dark:bg-white/[0.08] text-gray-800 dark:text-white border border-black/10 dark:border-white/[0.1]`}
            >
              <Printer className="w-4 h-4" />
              Print
            </button>
          </div>
        </div>
        {locStatus === 'denied' && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Location is turned off for this site, so masjids are in A–Z order. Allow location in your browser's site
            settings to sort by distance.
          </p>
        )}
        {!single && (
          <p className="text-xs text-gray-500 dark:text-white/40 sm:hidden">
            Swipe the table sideways to see every column — or tap <strong className="font-medium">Save image</strong> to keep a copy.
          </p>
        )}
      </div>

      {/* The sheet — this is what prints */}
      <div className="max-w-4xl mx-auto px-4 pb-10 print:px-0 print:pb-0 print:max-w-none">
        {error ? (
          <div className="rounded-2xl border border-red-200 dark:border-red-900/30 bg-red-50 dark:bg-red-950/20 p-6 text-center text-sm text-red-700 dark:text-red-400">
            Couldn't load the times. Please check your connection and try again.
          </div>
        ) : !model ? (
          <div className="flex items-center justify-center py-24 text-gray-400">
            <Loader className="w-5 h-5 animate-spin" />
          </div>
        ) : (
          <div className={`${PAPER} rounded-3xl print:rounded-none border border-black/[0.05] dark:border-white/[0.1] print:border-0 shadow-[0_1px_2px_rgba(60,40,10,0.05),0_12px_32px_-8px_rgba(60,40,10,0.18)] print:shadow-none overflow-hidden`}>
            {/* Header band */}
            <div className="relative overflow-hidden px-5 sm:px-6 py-5 print:py-3 bg-gradient-to-br from-gray-900 via-gray-900 to-[#12302A] print:bg-none print:bg-gray-900 text-white">
              <div
                aria-hidden="true"
                className="absolute inset-0 print:hidden"
                style={{
                  backgroundImage: STAR_TILE,
                  backgroundSize: '56px 56px',
                  WebkitMaskImage: 'linear-gradient(to left, #000, transparent 75%)',
                  maskImage: 'linear-gradient(to left, #000, transparent 75%)',
                }}
              />
              <div className="relative flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300">{eyebrow}</p>
                  <h2 className="mt-1 text-xl sm:text-2xl print:text-xl font-bold tracking-tight">{sheetTitle(region, view)}</h2>
                  <p className="mt-1 text-sm text-gray-300">
                    {model.dateLabel} · {model.hijriLabel}
                  </p>
                </div>
                <span className="text-lg font-bold tracking-tight text-amber-400 whitespace-nowrap">Dāimūn</span>
              </div>
            </div>

            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-[#EAE2D2] dark:bg-[#2C2C30] print:bg-[#EAE2D2] text-gray-700 dark:text-white/70 print:text-gray-700">
                    <th className="sticky left-0 z-[1] bg-[#EAE2D2] dark:bg-[#2C2C30] print:bg-[#EAE2D2] px-3 sm:px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.1em] min-w-[132px] sm:min-w-[190px]">
                      Masjid
                    </th>
                    {columns.map((c) => (
                      <th
                        key={c.label}
                        className={`${single ? 'px-4 sm:px-6 text-right' : `${GRID} px-1.5 sm:px-2 text-center`} py-3 text-[11px] font-semibold uppercase tracking-[0.1em] whitespace-nowrap`}
                      >
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={columns.length + 1} className="px-4 py-10 text-center text-gray-500 dark:text-white/40">
                        No masjids listed for {regionLabel(region)} yet.
                      </td>
                    </tr>
                  )}
                  {rows.map((r, i) => {
                    // Every other row is shaded. The pinned name cell needs its own solid colour to match.
                    const tone = i % 2 === 1 ? BAND : PAPER;
                    const dist = distances.get(r.id);
                    return (
                      <tr key={r.id} className={`${tone} border-t border-[#E8DFCE] dark:border-white/[0.06] print:border-gray-200 print:break-inside-avoid`}>
                        <th scope="row" className={`${tone} sticky left-0 z-[1] px-3 sm:px-4 py-3 text-left font-semibold text-[13px] sm:text-[15px] leading-snug text-gray-900 dark:text-white`}>
                          <div>{r.name}</div>
                          {(r.city || dist !== undefined) && (
                            <div className="mt-0.5 text-[11px] sm:text-xs font-normal text-gray-500 dark:text-white/45 print:text-gray-500">
                              {r.city}
                              {dist !== undefined && (
                                <span className="print:hidden">
                                  {r.city ? ' · ' : ''}
                                  {miles(dist)} mi
                                </span>
                              )}
                            </div>
                          )}
                        </th>
                        {columns.map((c) => {
                          const ts = c.times(r);
                          return (
                            <td
                              key={c.label}
                              className={`${
                                single ? 'px-4 sm:px-6 text-[16px] sm:text-[17px]' : `${GRID} px-1.5 sm:px-2 text-center text-[13px] sm:text-[15px]`
                              } py-3 tabular-nums whitespace-nowrap font-semibold text-gray-900 dark:text-white`}
                            >
                              {!ts.length ? (
                                <span className="text-gray-300 dark:text-white/20">—</span>
                              ) : (
                                // One prayer: several khutbahs sit side by side. Full sheet: stacked, to keep the column narrow.
                                <div className={single ? 'flex flex-wrap justify-end gap-x-4' : undefined}>
                                  {ts.map((t, k) => <div key={k}><Time t={t} /></div>)}
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 print:py-2 border-t border-[#E8DFCE] dark:border-white/[0.06] print:border-gray-200 text-xs text-gray-500 dark:text-white/40 print:text-gray-500">
              {sheetNotes(view).map((n) => <p key={n}>{n}</p>)}
              <p className="mt-1 font-medium text-emerald-700 dark:text-emerald-400 print:text-emerald-700">{sheetUrl(region, view)}</p>
            </div>
          </div>
        )}
        {view === 'jumuah' && model && (
          <p className="print:hidden mt-4 px-1 text-xs leading-relaxed text-gray-500 dark:text-white/40">
            Jumuah (also spelled Jummah or Jumma) khutbah times for masjids across {regionLabel(region)}. Tap Nearest to
            see the closest masjid first, or Copy link to send this list to someone.
          </p>
        )}
      </div>

      <style>{`
        @media print {
          html, body, .min-h-screen { background: white !important; min-height: 0 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .print\\:hidden { display: none !important; }
          @page { size: portrait; margin: 0.4in; }
          table { font-size: 11px; }
          th, td { padding-top: 2px !important; padding-bottom: 2px !important; }
          tbody td { font-size: 12.5px !important; }
          tbody th { font-size: 12.5px !important; line-height: 1.25 !important; }
          .sticky { position: static !important; }
        }
      `}</style>
    </div>
  );
}
