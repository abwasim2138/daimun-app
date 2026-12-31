import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, RefreshCw, CalendarDays, BellRing, MapPin, Plus, Building2, TriangleAlert, ChevronRight, Check,
} from 'lucide-react';
import { API_URL } from '../utils/api';
import { publicAnonKey } from '../utils/supabase/info';
import { cityOf } from '../utils/allTimes';
import { navigate } from '../utils/router';

const RequestMasjidModal = lazy(() => import('./RequestMasjidModal').then((m) => ({ default: m.RequestMasjidModal })));
const BugReportModal = lazy(() => import('./BugReportModal').then((m) => ({ default: m.BugReportModal })));
const RequestAccessPage = lazy(() => import('./RequestAccessPage').then((m) => ({ default: m.RequestAccessPage })));

interface MissionPageProps {
  onBack: () => void;
}

interface Stats {
  masjids: number;
  synced: number;
  cities: number;
}

/** Platforms we can't read any more: their masajid are updated by hand, even where sync is still switched on. */
const NOT_FOLLOWED = ['mawaqit', 'masjidbox'];

/** Live numbers for the hero, from the same public list the app uses. */
function useStats(): Stats | null {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/mosques`, { headers: { apikey: publicAnonKey, Authorization: `Bearer ${publicAnonKey}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d?.mosques) return;
        const shown = (d.mosques as any[]).filter((m) => !m.temporarilyHidden);
        setStats({
          masjids: shown.length,
          synced: shown.filter((m) => m.timeSync?.enabled && !NOT_FOLLOWED.includes(m.timeSync.source?.provider)).length,
          cities: new Set(shown.map((m) => cityOf(m.address)).filter(Boolean)).size,
        });
      })
      .catch(() => { /* the page reads fine without numbers */ });
    return () => { alive = false; };
  }, []);
  return stats;
}

const PILLARS = [
  {
    icon: RefreshCw,
    tint: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
    title: 'Reliable, wherever it comes from',
    body:
      "Masajid publish their times in many places: Masjidal, themasjidapp, Mohid, their own websites. Nobody has to switch. Where a masjid's platform lets us follow its schedule, its times update here automatically, and we hold back any that look stale. We update the rest by hand, with help from masjid admins and people who tell us when a time is wrong.",
  },
  {
    icon: CalendarDays,
    tint: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400',
    title: 'More than prayer times',
    body: 'Iqama and Jumuah times, janazas, halaqas and events from each masjid, together in one place.',
  },
  {
    icon: BellRing,
    tint: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
    title: 'A step ahead of you',
    body:
      "Not just information — help at the right moment. If the jamāʿah at the closest masjid is about to finish, we point you to the next one you can still make. If Fajr changes tomorrow, you hear about it today.",
  },
];

type Stage = { label: string; detail: string; state: 'done' | 'now' | 'goal' };

const STAGES: Stage[] = [
  { label: 'Tampa Bay', detail: 'From St. Petersburg and Clearwater to Brandon and Wesley Chapel', state: 'done' },
  { label: 'Orlando', detail: 'From Sanford and Longwood to Kissimmee and St. Cloud', state: 'done' },
  { label: 'The I-4 corridor and beyond', detail: 'Lakeland, Winter Haven, Lake Wales, Sebring and the masajid in between', state: 'now' },
  { label: 'All of Florida', detail: 'By Ramadan: Pensacola to Key West, so a traveller can always find a jamāʿah', state: 'goal' },
];

export function MissionPage({ onBack }: MissionPageProps) {
  const stats = useStats();
  // The forms open right here, over this page
  const [form, setForm] = useState<'request' | 'report' | 'access' | null>(null);
  const statLine = useMemo(() => {
    if (!stats) return null;
    return [
      { n: stats.masjids, label: 'masajid' },
      { n: stats.synced, label: 'update automatically' },
      { n: stats.cities, label: 'cities' },
    ];
  }, [stats]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#0A0A0A]">
      <header className="sticky top-0 z-40 bg-white/80 dark:bg-black/60 backdrop-blur-xl border-b border-gray-200/60 dark:border-white/[0.06]">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-gray-100 dark:hover:bg-white/[0.08] transition-colors -ml-1"
            aria-label="Go back"
          >
            <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-white/60" />
          </button>
          <h1 className="flex-1 text-[15px] font-semibold text-gray-900 dark:text-white/90 truncate">Our mission</h1>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pb-16 pt-6 space-y-6">
        {/* Hero */}
        <section className="relative rounded-3xl bg-gradient-to-br from-black via-[#04110E] to-[#031918] overflow-hidden ring-1 ring-white/5">
          <div className="absolute -top-10 -right-10 w-56 h-56 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-12 -left-12 w-44 h-44 rounded-full bg-teal-400/10 blur-3xl pointer-events-none" />
          <div className="relative p-6 sm:p-8">
            <p className="text-[11px] tracking-[0.2em] uppercase text-emerald-300/90 mb-3">Dāimūn · Our mission</p>
            <h2 className="text-[28px] sm:text-[32px] font-semibold text-white leading-[1.15]">
              Unity, one <span className="text-emerald-300">jamāʿah</span> at a time.
            </h2>
            <p className="mt-4 text-[15px] text-white/80 leading-relaxed">
              Daimun connects masjid communities, starting from Tampa Bay to Orlando, with prayer times and community
              news you can rely on — and a place to find them that thinks a step ahead.
            </p>
            {statLine && (
              <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-3 gap-3">
                {statLine.map((s) => (
                  <div key={s.label}>
                    <div className="text-[24px] font-semibold text-white tabular-nums leading-none">{s.n}</div>
                    <div className="mt-1.5 text-[12px] text-white/55 leading-snug">{s.label}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* What we do */}
        <section className="space-y-3">
          {PILLARS.map(({ icon: Icon, tint, title, body }) => (
            <div key={title} className="flex gap-4 p-5 rounded-2xl bg-white dark:bg-[#161616] border border-gray-200 dark:border-white/[0.08]">
              <span className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${tint}`}>
                <Icon className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-[16px] font-semibold text-gray-900 dark:text-white">{title}</h3>
                <p className="mt-1 text-[14px] leading-relaxed text-gray-600 dark:text-white/60">{body}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Where we are */}
        <section className="p-5 rounded-2xl bg-white dark:bg-[#161616] border border-gray-200 dark:border-white/[0.08]">
          <h3 className="flex items-center gap-2 text-[16px] font-semibold text-gray-900 dark:text-white">
            <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Where we are
          </h3>
          <ol className="mt-4">
            {STAGES.map((s, i) => (
              <li key={s.label} className="relative flex gap-3.5 pb-5 last:pb-0">
                {i < STAGES.length - 1 && (
                  <span className={`absolute left-[11px] top-6 bottom-0 w-px ${s.state === 'done' ? 'bg-emerald-300 dark:bg-emerald-500/40' : 'bg-gray-200 dark:bg-white/10'}`} />
                )}
                <span
                  className={`relative z-10 shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${
                    s.state === 'done'
                      ? 'bg-emerald-500 text-white'
                      : s.state === 'now'
                        ? 'bg-white dark:bg-[#161616] ring-2 ring-emerald-500'
                        : 'bg-white dark:bg-[#161616] ring-2 ring-gray-300 dark:ring-white/20'
                  }`}
                >
                  {s.state === 'done' && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                  {s.state === 'now' && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
                </span>
                <div className="min-w-0 -mt-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold text-gray-900 dark:text-white">{s.label}</span>
                    <span className={`text-[11px] font-semibold px-1.5 py-[1px] rounded-md ${
                      s.state === 'done'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : s.state === 'now'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                          : 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-white/60'
                    }`}>
                      {s.state === 'done' ? 'Live' : s.state === 'now' ? 'Adding now' : 'Goal'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[13px] leading-snug text-gray-500 dark:text-white/50">{s.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* How to help */}
        <section>
          <h3 className="px-1 mb-2 text-[13px] font-medium text-gray-500 dark:text-white/40">Help us get there</h3>
          <div className="rounded-2xl bg-white dark:bg-[#161616] border border-gray-200 dark:border-white/[0.08] divide-y divide-gray-100 dark:divide-white/[0.06] overflow-hidden">
            {[
              { icon: Plus, title: 'Know a masjid we’re missing?', sub: 'Tell us and we’ll add it', onClick: () => setForm('request') },
              { icon: Building2, title: 'Help run a masjid?', sub: 'Ask for access to keep its times and events up to date', onClick: () => setForm('access') },
              { icon: TriangleAlert, title: 'Spotted a wrong time?', sub: 'Let us know so we can fix it', onClick: () => setForm('report') },
            ].map(({ icon: Icon, title, sub, onClick }) => (
              <button key={title} onClick={onClick} className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors">
                <span className="shrink-0 w-9 h-9 rounded-xl bg-gray-100 dark:bg-white/[0.06] flex items-center justify-center">
                  <Icon className="w-4 h-4 text-gray-600 dark:text-white/60" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-medium text-gray-900 dark:text-white">{title}</span>
                  <span className="block text-[13px] text-gray-500 dark:text-white/45">{sub}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-gray-300 dark:text-white/25" />
              </button>
            ))}
          </div>
        </section>
      </main>

      <Suspense fallback={null}>
        {form === 'request' && <RequestMasjidModal onClose={() => setForm(null)} />}
        {form === 'report' && <BugReportModal onClose={() => setForm(null)} />}
        {form === 'access' && (
          // Full-screen sheet over this page: closing it comes straight back here
          <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-50 dark:bg-[#0a0a0a]">
            <RequestAccessPage
              onBack={() => setForm(null)}
              doneLabel="Done"
              onSwitchToLogin={() => {
                sessionStorage.setItem('open-login-modal', '1');
                navigate('/');
              }}
            />
          </div>
        )}
      </Suspense>
    </div>
  );
}
