import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { 
  ArrowLeft, Edit2, AlertTriangle, AlertCircle, Info, Clock, 
  CheckCircle, RefreshCw, ChevronRight, TrendingUp, Calendar,
  Zap, X, MapPin, Bell, Inbox, Plus, Loader,
  EyeOff, Eye, ChevronDown, Phone, Trash2, UserPlus, Mic,
  Moon, Utensils, Star, BookOpen, DoorClosed, Rows3, Mail, Building2,
  Search, MessageSquare, LogOut, Megaphone, Check, ShieldCheck, Users, Pencil, ShieldOff,
  KeyRound, Share2, Smartphone, HandHeart, MoreHorizontal, BarChart3
} from 'lucide-react';
import { toHijri } from 'hijri-converter';
import { Mosque } from '../App';
import { calculateIqamaTimes, getNextPrayer } from '../utils/iqamaCalculator';
import { timeToMinutes } from '../utils/prayerTimes';
import { REGIONS, isRegionKey, regionOfMosque, type RegionKey } from '../utils/allTimes';
import { CorrectionInbox } from './CorrectionInbox';
import { BugReportInbox } from './BugReportInbox';
import { useAuth } from './AuthContext';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import { API_URL, SITE_URL } from '../utils/api';
import { motion } from 'motion/react';
import { AnalyticsSection } from './AnalyticsSection';
import { MasjidScopeDropdown } from './MasjidScopeDropdown';
import { AdminHelpChat } from './AdminHelpChat';

interface AdminDashboardProps {
  mosques: Mosque[];
  isLoading?: boolean;
  onBack: () => void;
  onEditMosque: (mosque: Mosque) => void;
  onAddMosque: () => void;
  onAddJanaza: () => void;
  onViewRequests: () => void;
  onRefresh: () => Promise<void>;
  onLogout?: () => void;
}

/** True from mid-Sha'ban through the first days of Shawwal: the only time the Ramadan program matters */
function isRamadanSeason(now: Date): boolean {
  const h = toHijri(now.getFullYear(), now.getMonth() + 1, now.getDate());
  return (h.hm === 8 && h.hd >= 15) || h.hm === 9 || (h.hm === 10 && h.hd <= 3);
}

/** "3d ago" style freshness, and whether the latest change came from auto-sync */
function freshness(mosque: Mosque): { label: string; stale: boolean } {
  const localTs = typeof window !== 'undefined' ? localStorage.getItem(`mosque-updated:${mosque.id}`) : null;
  const at = mosque.updatedAt || localTs;
  if (!at) return { label: 'Never updated', stale: true };
  const h = (Date.now() - new Date(at).getTime()) / 3_600_000;
  const ago = h < 1 ? 'just now' : h < 24 ? `${Math.floor(h)}h ago` : h < 168 ? `${Math.floor(h / 24)}d ago` : `${Math.floor(h / 168)}w ago`;
  const auto = !!mosque.autoUpdatedAt && mosque.autoUpdatedAt === at;
  return { label: `${auto ? 'Auto-updated' : 'Updated'} ${ago}`, stale: h >= 24 * 30 };
}

/** The soonest scheduled change still to come, e.g. "Isha → 7:45 PM on Dec 3" */
function nextScheduledChange(mosque: Mosque): string | null {
  const n = new Date();
  const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; // local, not UTC
  const upcoming = (mosque.scheduledTimeChanges || [])
    .filter((c: any) => c?.startDate && c.startDate.slice(0, 10) > today && c.newTime)
    .sort((a: any, b: any) => a.startDate.localeCompare(b.startDate));
  const c: any = upcoming[0];
  if (!c) return null;
  const [y, m, d] = c.startDate.slice(0, 10).split('-').map(Number);
  const when = new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const prayer = String(c.prayer || '').charAt(0).toUpperCase() + String(c.prayer || '').slice(1);
  const more = upcoming.length > 1 ? ` · +${upcoming.length - 1} more` : '';
  return `${prayer} → ${c.newTime} on ${when}${more}`;
}

function MosqueQuickCard({
  mosque,
  onEdit,
  onHide,
  onToggleUserVisibility,
  isTogglingVisibility,
  isFirst,
  admins,
}: {
  /** emails of contributors assigned to this masjid (super admins only) */
  admins?: string[];
  mosque: Mosque;
  onEdit: () => void;
  onHide: () => void;
  onToggleUserVisibility: () => void;
  isTogglingVisibility?: boolean;
  isFirst?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // A tap that only closes the ⋯ menu shouldn't also open the edit page
  const menuJustClosedRef = useRef(false);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setMenuOpen(false);
      menuJustClosedRef.current = true;
      window.setTimeout(() => { menuJustClosedRef.current = false; }, 400);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  const now = new Date();
  const calculated = calculateIqamaTimes(
    mosque.latitude, mosque.longitude, mosque.iqamaTimes, now,
    mosque.calculationMethod || 'NorthAmerica', mosque.asrMethod || 'Standard', mosque.scheduledTimeChanges
  );
  const nextPrayer = getNextPrayer(calculated, mosque.offeredPrayers);
  const fresh = freshness(mosque);
  const change = nextScheduledChange(mosque);
  const autoSync = !!(mosque as any).timeSync?.enabled;
  const jumuah = calculated.jumuah ? (Array.isArray(calculated.jumuah) ? calculated.jumuah : [calculated.jumuah]) : [];

  const rp = mosque.ramadanProgram;
  const hasRamadanProgram = rp && (rp.tarawih || rp.iftarProvided || rp.itikaf || rp.qiyam || rp.khatmQuran);
  const showRamadan = isRamadanSeason(now);

  const share = () => {
    setMenuOpen(false);
    const url = `${SITE_URL}?masjid=${mosque.id}`;
    if (navigator.share) {
      navigator.share({ title: mosque.name, text: `${mosque.name} — Iqama Times`, url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div
      {...(isFirst ? { 'data-onboard': 'masjid-card' } : {})}
      // The whole card opens the edit page; the buttons inside stop the click from reaching here
      onClick={() => { if (!menuJustClosedRef.current) onEdit(); }}
      className={`cursor-pointer bg-white dark:bg-[#1C1C1C] border rounded-2xl transition-colors hover:border-gray-300 dark:hover:border-white/20 ${mosque.temporarilyHidden ? 'border-orange-300 dark:border-orange-700/40' : 'border-gray-200 dark:border-white/[0.1]'}`}
    >
      {mosque.temporarilyHidden && (
        <div className="rounded-t-2xl bg-orange-50 dark:bg-orange-950/20 border-b border-orange-200 dark:border-orange-800/30 px-4 py-2 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-[13px] font-medium text-orange-600 dark:text-orange-400">
            <EyeOff className="w-3.5 h-3.5" /> Hidden from users
          </span>
          <button onClick={(e) => { e.stopPropagation(); onToggleUserVisibility(); }} disabled={isTogglingVisibility} className="text-[13px] font-medium text-orange-600 dark:text-orange-400 underline underline-offset-2 disabled:opacity-50">
            {isTogglingVisibility ? 'Restoring…' : 'Make visible'}
          </button>
        </div>
      )}

      {/* Name and status */}
      <div className="px-4 pt-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[16px] font-semibold leading-snug text-gray-900 dark:text-white">{mosque.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <span className={fresh.stale ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-white/50'}>{fresh.label}</span>
            {autoSync && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                <RefreshCw className="w-3 h-3" /> Auto-sync
              </span>
            )}
            {!!admins?.length && (
              <span
                title={admins.join('\n')}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400"
              >
                <ShieldCheck className="w-3 h-3" /> {admins.length === 1 ? 'Admin' : `${admins.length} admins`}
              </span>
            )}
          </div>
        </div>
        <div className="relative flex-shrink-0" ref={menuRef} onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="More actions"
            aria-expanded={menuOpen}
            className="p-2 -mr-2 -mt-1 rounded-lg text-gray-500 dark:text-white/50 hover:bg-gray-100 dark:hover:bg-white/[0.08] active:scale-95"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <MoreHorizontal className="w-5 h-5" />}
          </button>
          {menuOpen && (
            <div role="menu" className="absolute right-0 top-full mt-1 z-20 w-52 overflow-hidden rounded-xl bg-white dark:bg-[#2C2C2E] border border-gray-200 dark:border-white/[0.1] shadow-lg">
              <button role="menuitem" onClick={share} className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[14px] text-gray-700 dark:text-white/80 hover:bg-gray-50 dark:hover:bg-white/[0.06]">
                <Share2 className="w-4 h-4" /> Share masjid page
              </button>
              <button role="menuitem" onClick={() => { setMenuOpen(false); onToggleUserVisibility(); }} disabled={isTogglingVisibility} className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[14px] text-gray-700 dark:text-white/80 hover:bg-gray-50 dark:hover:bg-white/[0.06] disabled:opacity-50">
                {mosque.temporarilyHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                {mosque.temporarilyHidden ? 'Show to users' : 'Hide from users'}
              </button>
              <button role="menuitem" onClick={() => { setMenuOpen(false); onHide(); }} {...(isFirst ? { 'data-onboard': 'hide-btn' } : {})} className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[14px] text-gray-500 dark:text-white/55 hover:bg-gray-50 dark:hover:bg-white/[0.06] border-t border-gray-100 dark:border-white/[0.06]">
                <X className="w-4 h-4" /> Remove from my dashboard
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Today's iqama times */}
      <div className="px-4 pt-3">
        <div className="grid grid-cols-5 rounded-xl bg-gray-50 dark:bg-white/[0.03] divide-x divide-gray-200/70 dark:divide-white/[0.06]">
          {(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const).map((prayer) => {
            const offered = !mosque.offeredPrayers || mosque.offeredPrayers.length === 0 || mosque.offeredPrayers.includes(prayer);
            const isNext = offered && nextPrayer.name.toLowerCase() === prayer;
            const [t, ap] = offered ? calculated[prayer].iqama.split(' ') : ['—', ''];
            return (
              <div key={prayer} className={`py-2 text-center ${isNext ? 'bg-emerald-50 dark:bg-emerald-500/10 first:rounded-l-xl last:rounded-r-xl' : ''}`}>
                <div className={`text-[11px] font-medium ${isNext ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-500 dark:text-white/45'}`}>
                  {prayer.charAt(0).toUpperCase() + prayer.slice(1)}
                </div>
                <div className={`mt-0.5 text-[15px] leading-tight tabular-nums ${isNext ? 'font-semibold text-emerald-800 dark:text-emerald-300' : offered ? 'font-medium text-gray-900 dark:text-white/85' : 'text-gray-300 dark:text-white/20'}`}>
                  {t}
                </div>
                {ap && <div className="text-[10px] text-gray-400 dark:text-white/35">{ap}</div>}
              </div>
            );
          })}
        </div>
        {jumuah.length > 0 && (
          <div className="mt-2 text-[13px] text-gray-600 dark:text-white/60">
            <span className="font-medium text-gray-700 dark:text-white/75">Jumuah</span> {jumuah.map((j: any) => j.khutbah).join(' · ')}
          </div>
        )}
        {change && (
          <div className="mt-1.5 flex items-center gap-1.5 text-[13px] text-blue-700 dark:text-blue-400">
            <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
            <span>Coming up: {change}</span>
          </div>
        )}
      </div>

      {/* Ramadan program: only around Ramadan */}
      {showRamadan && (
        <div className="px-4 pt-3">
          {hasRamadanProgram && rp ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              <Moon className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
              {rp.tarawih && <span className="px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300">Tarawih{rp.tarawihTime ? ` ${rp.tarawihTime}` : ''}</span>}
              {rp.iftarProvided && <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300">Iftar</span>}
              {rp.qiyam && <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">Qiyam</span>}
              {rp.itikaf && <span className="px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-300">I’tikaf</span>}
              {rp.khatmQuran && <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">Khatm</span>}
            </div>
          ) : (
            <button onClick={(e) => { e.stopPropagation(); onEdit(); }} className="w-full flex items-center gap-2 rounded-xl bg-purple-50 dark:bg-purple-500/10 px-3 py-2 text-left text-[13px] text-purple-800 dark:text-purple-300 active:scale-[0.99]">
              <Moon className="w-4 h-4 flex-shrink-0" />
              <span className="flex-1">Add this year’s Ramadan program</span>
              <ChevronRight className="w-4 h-4 flex-shrink-0 opacity-60" />
            </button>
          )}
        </div>
      )}

      {/* One clear action */}
      <div className="p-4 pt-3">
        <button
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-[14px] font-medium hover:bg-gray-800 dark:hover:bg-white/90 active:scale-[0.99] transition"
        >
          <Edit2 className="w-4 h-4" /> Edit times &amp; events
        </button>
      </div>
    </div>
  );
}

function EarlyAccessSection() {
  const { accessToken } = useAuth();
  const [list, setList] = useState<{ email: string; signedUpAt: string }[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const load = async () => {
    if (list !== null) return;
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/early-access`, {
        headers: { 'Authorization': `Bearer ${accessToken}`, 'apikey': publicAnonKey },
      });
      const data = await res.json();
      setList(data.list || []);
    } catch {
      setList([]);
    } finally {
      setIsLoading(false);
    }
  };

  const toggle = () => {
    if (!expanded) load();
    setExpanded(p => !p);
  };

  return (
    <div className="bg-white dark:bg-[#1C1C1C] rounded-2xl border border-gray-200 dark:border-white/[0.1] overflow-hidden">
      <button
        onClick={toggle}
        className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 bg-green-50 dark:bg-green-950/30 rounded-xl flex-shrink-0">
            <Smartphone className="w-4 h-4 text-green-600 dark:text-green-400" />
          </div>
          <div className="text-left">
            <p className="text-sm font-medium text-gray-900 dark:text-white">Android Early Access</p>
            <p className="text-xs text-gray-500 dark:text-white/40">
              {list !== null ? `${list.length} sign-up${list.length !== 1 ? 's' : ''}` : 'Beta testers waitlist'}
            </p>
          </div>
        </div>
        <ChevronDown className={`w-4 h-4 text-gray-400 dark:text-white/30 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="border-t border-gray-100 dark:border-white/[0.06] px-4 py-3">
          {isLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader className="w-4 h-4 animate-spin text-gray-400 dark:text-white/30" />
            </div>
          ) : list && list.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-white/40 text-center py-4">No sign-ups yet.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(list || []).map((item) => (
                <div key={item.email} className="flex items-center justify-between py-1.5 border-b border-gray-50 dark:border-white/[0.04] last:border-0">
                  <span className="text-sm text-gray-800 dark:text-white/80 font-mono">{item.email}</span>
                  <span className="text-xs text-gray-400 dark:text-white/30 ml-3 flex-shrink-0">
                    {new Date(item.signedUpAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-white/[0.06]">
            <button
              onClick={() => { setList(null); load(); }}
              className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-white/40 hover:text-gray-700 dark:hover:text-white/60 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DeedsInterest {
  id: string;
  name: string;
  phone: string;
  utility: 'electricity' | 'water' | 'either';
  submittedAt: string;
  contacted?: boolean;
}

const UTILITY_LABEL: Record<DeedsInterest['utility'], string> = {
  electricity: 'Electricity',
  water: 'Water',
  either: 'Either',
};

/** People who offered to cover a masjid's utility bill via /deeds. */
function DeedsInterestSection() {
  const { accessToken } = useAuth();
  const [list, setList] = useState<DeedsInterest[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const authHeaders = { 'Authorization': `Bearer ${accessToken}`, 'apikey': publicAnonKey };

  const load = async (force = false) => {
    if (list !== null && !force) return;
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/deeds-interest`, { headers: authHeaders });
      const data = await res.json();
      setList(data.list || []);
    } catch {
      setList([]);
    } finally {
      setIsLoading(false);
    }
  };

  const toggle = () => {
    if (!expanded) load();
    setExpanded(p => !p);
  };

  const setContacted = async (entry: DeedsInterest, contacted: boolean) => {
    setList(prev => (prev || []).map(e => (e.id === entry.id ? { ...e, contacted } : e)));
    try {
      await fetch(`${API_URL}/deeds-interest/${entry.id}`, {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacted }),
      });
    } catch {
      // Revert on failure so the UI doesn't lie about what's saved
      setList(prev => (prev || []).map(e => (e.id === entry.id ? { ...e, contacted: !contacted } : e)));
    }
  };

  const remove = async (entry: DeedsInterest) => {
    if (!confirm(`Remove ${entry.name} from the deeds list?`)) return;
    const prev = list;
    setList(l => (l || []).filter(e => e.id !== entry.id));
    try {
      await fetch(`${API_URL}/deeds-interest/${entry.id}`, { method: 'DELETE', headers: authHeaders });
    } catch {
      setList(prev || []);
    }
  };

  const pending = (list || []).filter(e => !e.contacted).length;

  return (
    <div className="bg-white dark:bg-[#1C1C1C] rounded-2xl border border-gray-200 dark:border-white/[0.1] overflow-hidden">
      <button
        onClick={toggle}
        className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 bg-amber-50 dark:bg-amber-950/30 rounded-xl flex-shrink-0">
            <HandHeart className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-left">
            <p className="text-sm font-medium text-gray-900 dark:text-white">Cover a Bill</p>
            <p className="text-xs text-gray-500 dark:text-white/40">
              {list !== null
                ? `${list.length} interested${pending > 0 ? ` · ${pending} to call` : ''}`
                : 'Utility sponsorship offers'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {pending > 0 && (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400">
              {pending}
            </span>
          )}
          <ChevronDown className={`w-4 h-4 text-gray-400 dark:text-white/30 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {expanded && (
        <div className="border-t border-gray-100 dark:border-white/[0.06] px-4 py-3">
          {isLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader className="w-4 h-4 animate-spin text-gray-400 dark:text-white/30" />
            </div>
          ) : list && list.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-white/40 text-center py-4">No offers yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {(list || []).map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 transition-opacity ${
                    item.contacted
                      ? 'border-gray-100 dark:border-white/[0.05] opacity-55'
                      : 'border-gray-200 dark:border-white/[0.1]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{item.name}</p>
                      <p className="text-xs text-gray-500 dark:text-white/40 font-mono mt-0.5">{item.phone}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-white/[0.08] text-gray-600 dark:text-white/50">
                        {UTILITY_LABEL[item.utility] || item.utility}
                      </span>
                      <span className="text-[11px] text-gray-400 dark:text-white/30">
                        {new Date(item.submittedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mt-2.5">
                    <a
                      href={`tel:${item.phone.replace(/\D/g, '')}`}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 text-xs hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition-colors"
                    >
                      <Phone className="w-3 h-3" />
                      Call
                    </a>
                    <a
                      href={`sms:${item.phone.replace(/\D/g, '')}?&body=${encodeURIComponent(
                        `Assalamu Alaykum ${item.name.split(' ')[0]}, thank you for offering to help cover a masjid's bills through Dāimūn. Do you have a few minutes to go over what's open right now?`
                      )}`}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-100 dark:bg-white/[0.08] text-gray-600 dark:text-white/60 text-xs hover:bg-gray-200 dark:hover:bg-white/[0.12] transition-colors"
                    >
                      <MessageSquare className="w-3 h-3" />
                      Message
                    </a>
                    <button
                      onClick={() => setContacted(item, !item.contacted)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                        item.contacted
                          ? 'bg-gray-100 dark:bg-white/[0.08] text-gray-500 dark:text-white/40'
                          : 'bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-950/50'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      {item.contacted ? 'Reached' : 'Mark reached'}
                    </button>
                    <button
                      onClick={() => remove(item)}
                      className="ml-auto p-1.5 rounded-lg text-gray-400 dark:text-white/30 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-white/[0.06]">
            <button
              onClick={() => load(true)}
              className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-white/40 hover:text-gray-700 dark:hover:text-white/60 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminDashboard({
  mosques,
  isLoading,
  onBack,
  onEditMosque,
  onAddMosque,
  onAddJanaza,
  onViewRequests,
  onRefresh,
  onLogout,
}: AdminDashboardProps) {
  const { accessToken } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [expandedSection, setExpandedSection] = useState<'reports' | 'bugs' | 'requests' | null>(null);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // Super admins see every masjid: split the list into Tampa Bay / Orlando
  const [adminRegion, setAdminRegionState] = useState<RegionKey>(() => {
    try {
      const v = localStorage.getItem('daimun-admin-region');
      return isRegionKey(v) ? v : 'tampa';
    } catch {
      return 'tampa';
    }
  });
  const setAdminRegion = (r: RegionKey) => {
    setAdminRegionState(r);
    try { localStorage.setItem('daimun-admin-region', r); } catch { /* storage blocked */ }
  };
  const [hiddenMosqueIds, setHiddenMosqueIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem('admin-hidden-mosques');
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });
  const [showHiddenSection, setShowHiddenSection] = useState(false);
  const [togglingVisibilityId, setTogglingVisibilityId] = useState<string | null>(null);
  const [confirmHideMosque, setConfirmHideMosque] = useState<Mosque | null>(null);

  // Access requests state
  const [accessRequests, setAccessRequests] = useState<any[]>([]);
  const [accessRequestsLoading, setAccessRequestsLoading] = useState(false);
  const [dismissingRequestId, setDismissingRequestId] = useState<string | null>(null);
  // Masjid scope selection for access request approval
  const [scopeSelections, setScopeSelections] = useState<Record<string, Set<string>>>({});
  const [savingScopeId, setSavingScopeId] = useState<string | null>(null);
  const [scopeSavedIds, setScopeSavedIds] = useState<Set<string>>(new Set());
  // Account creation from access request
  const [creatingAccountId, setCreatingAccountId] = useState<string | null>(null);
  const [createdAccountInfo, setCreatedAccountInfo] = useState<{ reqId: string; email: string; resetSent: boolean } | null>(null);
  const [resendingResetId, setResendingResetId] = useState<string | null>(null);

  // Admin scope (per-user masjid visibility) — null = super admin (all)
  const [adminScope, setAdminScope] = useState<string[] | null>(null);
  const [scopeLoaded, setScopeLoaded] = useState(false);
  // Manage Scopes panel (super admin only)
  const [showManageScopes, setShowManageScopes] = useState(false);
  const [allScopes, setAllScopes] = useState<any[]>([]);
  const [scopesLoading, setScopesLoading] = useState(false);
  const [editingScopeEmail, setEditingScopeEmail] = useState<string | null>(null);
  const [editingScopeIds, setEditingScopeIds] = useState<Set<string>>(new Set());
  const [scopeActionLoading, setScopeActionLoading] = useState<string | null>(null);

  // Community reports count state (driven by child components)
  const [correctionCounts, setCorrectionCounts] = useState({ pending: 0, total: 0 });
  const [bugCounts, setBugCounts] = useState({ open: 0, total: 0 });

  const handleCorrectionCountChange = useCallback((pending: number, total: number) => {
    setCorrectionCounts(prev => prev.pending === pending && prev.total === total ? prev : { pending, total });
  }, []);
  const handleBugCountChange = useCallback((open: number, total: number) => {
    setBugCounts(prev => prev.open === open && prev.total === total ? prev : { open, total });
  }, []);

  // Total action-needed count across all community tabs
  // Scoped admins don't see access requests, so exclude from their count
  const requestCountForBadge = (adminScope === null && scopeLoaded) ? accessRequests.length : 0;
  const totalActionNeeded = correctionCounts.pending + bugCounts.open + requestCountForBadge;

  // API_URL imported from /utils/api.ts

  // Animation guard — entrance animations only play on the very first mount.
  // After that, sections appear instantly so state-driven re-renders don't flicker.
  const hasAnimatedRef = useRef(false);
  useEffect(() => {
    if (!isLoading) {
      const timer = setTimeout(() => { hasAnimatedRef.current = true; }, 1500);
      return () => clearTimeout(timer);
    }
  }, [isLoading]);

  // Helper: staggered entrance props matching the home screen pattern.
  // delay is the base stagger offset for this section.
  const stagger = (delay: number) => ({
    initial: hasAnimatedRef.current ? false as const : { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: hasAnimatedRef.current ? { duration: 0 } : { duration: 0.4, delay, ease: [0.25, 0.1, 0.25, 1] },
  });

  // Fetch admin scope + access requests on mount
  useEffect(() => {
    if (!accessToken) return;
    // Fetch current user's masjid scope
    const fetchScope = async () => {
      try {
        const res = await fetch(`${API_URL}/auth/my-scope`, {
          headers: { 'Authorization': `Bearer ${accessToken}`, 'apikey': publicAnonKey },
        });
        if (res.ok) {
          const data = await res.json();
          setAdminScope(data.scope?.allowedMosqueIds || null);
        }
      } catch (err) {
        console.error('Failed to fetch admin scope:', err);
      } finally {
        setScopeLoaded(true);
      }
    };
    fetchScope();
    const fetchRequests = async () => {
      setAccessRequestsLoading(true);
      try {
        const res = await fetch(`${API_URL}/auth/access-requests`, {
          headers: { 'Authorization': `Bearer ${accessToken}`, 'apikey': publicAnonKey },
        });
        if (res.ok) {
          const data = await res.json();
          setAccessRequests(data.requests || []);
        }
      } catch (err) {
        console.error('Failed to fetch access requests:', err);
      } finally {
        setAccessRequestsLoading(false);
      }
    };
    fetchRequests();
  }, [accessToken]);

  const dismissAccessRequest = async (id: string) => {
    setDismissingRequestId(id);
    try {
      await fetch(`${API_URL}/auth/access-requests/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}`, 'apikey': publicAnonKey },
      });
      setAccessRequests(prev => prev.filter(r => r.id !== id));
    } catch (err) {
      console.error('Failed to dismiss access request:', err);
    } finally {
      setDismissingRequestId(null);
    }
  };

  // Save masjid scope for an access request's email
  const saveAdminScope = async (reqId: string, email: string, selectedIds: Set<string>) => {
    setSavingScopeId(reqId);
    try {
      const res = await fetch(`${API_URL}/auth/admin-scope`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'apikey': publicAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, allowedMosqueIds: Array.from(selectedIds) }),
      });
      if (res.ok) {
        setScopeSavedIds(prev => new Set([...prev, reqId]));
      }
    } catch (err) {
      console.error('Failed to save admin scope:', err);
    } finally {
      setSavingScopeId(null);
    }
  };

  // Create account for an access request
  const createAccountForRequest = async (req: any) => {
    const currentSelection = scopeSelections[req.id] || new Set<string>(req.mosqueIds || []);
    if (currentSelection.size === 0) return;
    setCreatingAccountId(req.id);
    try {
      // 1. Save scope first
      await fetch(`${API_URL}/auth/admin-scope`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'apikey': publicAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: req.email, allowedMosqueIds: Array.from(currentSelection) }),
      });
      // 2. Generate an internal random password (user will reset via email)
      const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
      let internalPassword = '';
      for (let i = 0; i < 16; i++) internalPassword += chars[Math.floor(Math.random() * chars.length)];
      // 3. Create the account
      const res = await fetch(`${API_URL}/auth/signup`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'apikey': publicAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: req.email, password: internalPassword, name: req.name }),
      });
      if (!res.ok) {
        const err = await res.json();
        alert(err.error || 'Failed to create account');
        return;
      }
      // 4. Send password reset email so the user sets their own password
      let resetSent = false;
      try {
        const resetRes = await fetch(`${API_URL}/auth/send-reset`, {
          method: 'POST',
          headers: { 'apikey': publicAnonKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: req.email }),
        });
        resetSent = resetRes.ok;
      } catch { /* non-fatal — user can resend */ }
      setCreatedAccountInfo({ reqId: req.id, email: req.email, resetSent });
    } catch (err) {
      console.error('Failed to create account:', err);
      alert('Failed to create account. Please try again.');
    } finally {
      setCreatingAccountId(null);
    }
  };

  // Resend password reset email
  const resendResetEmail = async (reqId: string, email: string) => {
    setResendingResetId(reqId);
    try {
      const res = await fetch(`${API_URL}/auth/send-reset`, {
        method: 'POST',
        headers: { 'apikey': publicAnonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        setCreatedAccountInfo(prev => prev ? { ...prev, resetSent: true } : prev);
      } else {
        alert('Failed to resend reset email. Please try again.');
      }
    } catch {
      alert('Failed to resend reset email. Please try again.');
    } finally {
      setResendingResetId(null);
    }
  };

  // Fetch all admin scopes (for Manage Scopes panel)
  const fetchAllScopes = async () => {
    setScopesLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/admin-scopes`, {
        headers: { 'Authorization': `Bearer ${accessToken}`, 'apikey': publicAnonKey },
      });
      if (res.ok) {
        const data = await res.json();
        setAllScopes(data.scopes || []);
      }
    } catch (err) {
      console.error('Failed to fetch admin scopes:', err);
    } finally {
      setScopesLoading(false);
    }
  };

  // Update an existing scope
  const updateExistingScope = async (email: string, newIds: Set<string>) => {
    setScopeActionLoading(email);
    try {
      const res = await fetch(`${API_URL}/auth/admin-scope`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'apikey': publicAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, allowedMosqueIds: Array.from(newIds) }),
      });
      if (res.ok) {
        setEditingScopeEmail(null);
        await fetchAllScopes();
      }
    } catch (err) {
      console.error('Failed to update scope:', err);
    } finally {
      setScopeActionLoading(null);
    }
  };

  // Remove a scope (grant full access)
  const removeScope = async (email: string) => {
    setScopeActionLoading(email);
    try {
      const res = await fetch(`${API_URL}/auth/admin-scope`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'apikey': publicAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, allowedMosqueIds: [] }),
      });
      if (res.ok) {
        await fetchAllScopes();
      }
    } catch (err) {
      console.error('Failed to remove scope:', err);
    } finally {
      setScopeActionLoading(null);
    }
  };

  // Toggle temporarily hidden from users (server-persisted)
  // When hiding: show confirmation dialog first. When restoring: execute immediately.
  const requestToggleUserVisibility = (mosque: Mosque) => {
    if (!mosque.temporarilyHidden) {
      setConfirmHideMosque(mosque); // Hiding → confirm first
    } else {
      executeToggleUserVisibility(mosque); // Restoring → no confirmation needed
    }
  };

  const executeToggleUserVisibility = async (mosque: Mosque) => {
    setConfirmHideMosque(null);
    setTogglingVisibilityId(mosque.id);
    const token = accessToken || publicAnonKey;
    const newValue = !mosque.temporarilyHidden;
    try {
      const res = await fetch(`${API_URL}/mosques/${mosque.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'apikey': publicAnonKey,
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ temporarilyHidden: newValue }),
      });
      if (res.ok) {
        await onRefresh();
      } else {
        console.error('Failed to toggle user visibility:', await res.text());
      }
    } catch (err) {
      console.error('Failed to toggle user visibility:', err);
    } finally {
      setTogglingVisibilityId(null);
    }
  };

  // Apply admin scope filter first (scoped admins only see assigned masjids)
  const scopedMosques = useMemo(() => {
    if (!adminScope) return mosques; // null = super admin, see all
    const allowed = new Set(adminScope);
    return mosques.filter(m => allowed.has(m.id));
  }, [mosques, adminScope]);

  const isSuperAdmin = adminScope === null && scopeLoaded;

  // Super admins see which masajid have a contributor assigned
  useEffect(() => {
    if (isSuperAdmin && accessToken) fetchAllScopes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin, accessToken]);
  const adminsByMosque = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of allScopes) {
      for (const id of (s?.allowedMosqueIds || []) as string[]) {
        map.set(id, [...(map.get(id) || []), s.email]);
      }
    }
    return map;
  }, [allScopes]);

  // Derive visible/hidden mosque lists (from scoped set)
  const visibleMosques = useMemo(() => scopedMosques.filter(m => !hiddenMosqueIds.has(m.id)), [scopedMosques, hiddenMosqueIds]);
  const hiddenMosques = useMemo(() => scopedMosques.filter(m => hiddenMosqueIds.has(m.id)), [scopedMosques, hiddenMosqueIds]);
  const userHiddenCount = useMemo(() => scopedMosques.filter(m => m.temporarilyHidden).length, [scopedMosques]);

  // Region tabs only when the list is long and spans both areas; an admin of a
  // few masajid just sees them all.
  const regionCounts = useMemo(() => {
    const c: Record<RegionKey, number> = { tampa: 0, orlando: 0 };
    visibleMosques.forEach(m => { c[regionOfMosque(m)]++; });
    return c;
  }, [visibleMosques]);
  const showRegionTabs = visibleMosques.length > 6 && regionCounts.tampa > 0 && regionCounts.orlando > 0;
  const inRegion = (m: Mosque) => !showRegionTabs || regionOfMosque(m) === adminRegion;
  // Compare times within the region shown: Tampa's and Orlando's differ anyway
  const compareMosques = useMemo(
    () => (showRegionTabs ? scopedMosques.filter(m => regionOfMosque(m) === adminRegion) : scopedMosques),
    [scopedMosques, showRegionTabs, adminRegion],
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await onRefresh();
    setIsRefreshing(false);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#111111]">
      {/* Header */}
      <motion.div {...stagger(0)} className="sticky top-0 z-30 bg-gray-50 dark:bg-[#111111] border-b border-gray-200 dark:border-white/[0.1]">
        <div className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-2 hover:bg-gray-100 dark:hover:bg-white/[0.08] rounded-lg transition-colors active:scale-95"
              aria-label="Back"
            >
              <ArrowLeft className="w-5 h-5 text-gray-900 dark:text-white" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold text-gray-900 dark:text-white">Admin Dashboard</h1>
                {adminScope && scopeLoaded && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/30">
                    <ShieldCheck className="w-3 h-3" />
                    Scoped
                  </span>
                )}
              </div>
              <p className="text-[12px] text-gray-500 dark:text-white/40">
                {adminScope
                  ? `${scopedMosques.length} ${scopedMosques.length !== 1 ? 'masajid' : 'masjid'} assigned`
                  : hiddenMosques.length > 0
                  ? `${visibleMosques.length} of ${scopedMosques.length} ${scopedMosques.length !== 1 ? 'masajid' : 'masjid'} shown`
                  : `${scopedMosques.length} ${scopedMosques.length !== 1 ? 'masajid' : 'masjid'} managed`
                }
                {userHiddenCount > 0 && (
                  <span className="text-orange-500 dark:text-orange-400">{` · ${userHiddenCount} hidden from users`}</span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="p-2 hover:bg-gray-100 dark:hover:bg-white/[0.08] rounded-lg transition-colors active:scale-95 disabled:opacity-50"
              aria-label="Refresh"
            >
              <RefreshCw className={`w-5 h-5 text-gray-600 dark:text-white/60 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
            {onLogout && (
              <button
                onClick={onLogout}
                className="p-2 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition-colors active:scale-95"
                aria-label="Log out"
                title="Log out"
              >
                <LogOut className="w-5 h-5 text-gray-600 dark:text-white/60" />
              </button>
            )}
          </div>
        </div>
      </motion.div>

      <div className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 py-6 space-y-6">
        {/* Loading State */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <Loader className="w-6 h-6 text-gray-400 dark:text-white/40 animate-spin" />
            <p className="text-sm text-gray-500 dark:text-white/40">Loading masjid data...</p>
          </div>
        ) : (
        <>
        {/* Inbox: community reports, bug reports and access requests. Hidden when there's nothing
            to do (it stays mounted so the counts keep updating). */}
        <motion.div {...stagger(0.03)} data-onboard="health" className={totalActionNeeded > 0 ? 'bg-white dark:bg-[#1C1C1C] rounded-2xl border border-gray-200 dark:border-white/[0.1] p-4' : 'hidden'}>
          <div className="flex items-center gap-2 mb-3">
            <Inbox className="w-4 h-4 text-gray-500 dark:text-white/50" />
            <h2 className="text-[15px] font-semibold text-gray-900 dark:text-white">Needs your attention</h2>
          </div>
          <div className="flex gap-2 flex-wrap">
            {correctionCounts.pending > 0 && (
              <button
                onClick={() => setExpandedSection(expandedSection === 'reports' ? null : 'reports')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors ${expandedSection === 'reports' ? 'bg-amber-500 text-white border-transparent' : 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900/40'}`}
              >
                <Inbox className="w-3.5 h-3.5" />
                {correctionCounts.pending} time report{correctionCounts.pending !== 1 ? 's' : ''}
              </button>
            )}
            {bugCounts.open > 0 && (
              <button
                onClick={() => setExpandedSection(expandedSection === 'bugs' ? null : 'bugs')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors ${expandedSection === 'bugs' ? 'bg-red-500 text-white border-transparent' : 'bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border-red-200 dark:border-red-900/40'}`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {bugCounts.open} bug report{bugCounts.open !== 1 ? 's' : ''}
              </button>
            )}
            {isSuperAdmin && accessRequests.length > 0 && (
              <button
                onClick={() => setExpandedSection(expandedSection === 'requests' ? null : 'requests')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors ${expandedSection === 'requests' ? 'bg-blue-500 text-white border-transparent' : 'bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-900/40'}`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                {accessRequests.length} access request{accessRequests.length !== 1 ? 's' : ''}
              </button>
            )}
          </div>

          {/* ── Expanded content rendered INSIDE the Health card ── */}
          {expandedSection && (
            <div className="mt-4 pt-4 border-t border-gray-100 dark:border-white/[0.06]">
              {/* Community Reports */}
              {expandedSection === 'reports' && (
                <CorrectionInbox
                  mosques={scopedMosques}
                  accessToken={accessToken}
                  onEditMosque={onEditMosque}
                  hideHeader
                  onCountChange={handleCorrectionCountChange}
                />
              )}

              {/* Bug Reports */}
              {expandedSection === 'bugs' && (
                <BugReportInbox
                  accessToken={accessToken}
                  hideHeader
                  onCountChange={handleBugCountChange}
                />
              )}

              {/* Access Requests */}
              {expandedSection === 'requests' && (
                <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-2.5 lg:space-y-0">
                  {accessRequestsLoading ? (
                    <div className="flex items-center justify-center py-6 lg:col-span-2">
                      <Loader className="w-5 h-5 text-gray-400 dark:text-white/30 animate-spin" />
                    </div>
                  ) : accessRequests.length === 0 ? (
                    <div className="rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-gray-200/60 dark:border-white/[0.06] p-6 text-center lg:col-span-2">
                      <p className="text-sm text-gray-500 dark:text-white/40">No pending requests</p>
                    </div>
                  ) : (
                    accessRequests.map((req: any) => (
                      <div
                        key={req.id}
                        className="rounded-xl bg-blue-50/40 dark:bg-blue-950/10 border border-blue-200/50 dark:border-blue-900/20 overflow-hidden"
                      >
                        <div className="p-3.5">
                          <div className="flex items-start justify-between gap-3 mb-2">
                            <div className="flex-1 min-w-0">
                              <div className="text-[13px] font-medium text-gray-900 dark:text-white">{req.name}</div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <Mail className="w-3 h-3 text-gray-400 dark:text-white/30" />
                                <span className="text-[11px] text-gray-500 dark:text-white/50">{req.email}</span>
                              </div>
                            </div>
                            <span className="text-[11px] text-gray-400 dark:text-white/25 flex-shrink-0">
                              {new Date(req.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                            </span>
                          </div>
                          {req.mosqueNames && req.mosqueNames.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mb-2">
                              <span className="text-[10px] text-gray-400 dark:text-white/25 uppercase tracking-wider">Requested:</span>
                              {req.mosqueNames.map((name: string, i: number) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-300 bg-blue-100/60 dark:bg-blue-950/30 px-2 py-0.5 rounded-full"
                                >
                                  <Building2 className="w-2.5 h-2.5" />
                                  {name}
                                </span>
                              ))}
                            </div>
                          )}
                          {req.message && (
                            <p className="text-[11px] text-gray-500 dark:text-white/40 bg-white/60 dark:bg-white/[0.03] rounded-lg px-2.5 py-1.5 mb-2.5">
                              &ldquo;{req.message}&rdquo;
                            </p>
                          )}
                          {/* ── Masjid scope dropdown ── */}
                          {isSuperAdmin && (() => {
                            const currentSelection = scopeSelections[req.id]
                              || new Set<string>(req.mosqueIds || []);
                            const toggleMosque = (mosqueId: string) => {
                              const next = new Set(currentSelection);
                              if (next.has(mosqueId)) next.delete(mosqueId);
                              else next.add(mosqueId);
                              setScopeSelections(prev => ({ ...prev, [req.id]: next }));
                              setScopeSavedIds(prev => { const n = new Set(prev); n.delete(req.id); return n; });
                            };
                            const isCreating = creatingAccountId === req.id;
                            const wasCreated = createdAccountInfo?.reqId === req.id;
                            return (
                              <div className="mb-2.5">
                                <div className="flex items-center gap-1.5 mb-1.5">
                                  <ShieldCheck className="w-3 h-3 text-gray-400 dark:text-white/30" />
                                  <span className="text-[10px] text-gray-400 dark:text-white/30 uppercase tracking-wider">Assign masjids</span>
                                </div>
                                <MasjidScopeDropdown
                                  mosques={mosques}
                                  selectedIds={currentSelection}
                                  onToggle={toggleMosque}
                                  label="Select masjids to assign..."
                                  disabled={isCreating || wasCreated}
                                />
                              </div>
                            );
                          })()}
                          {/* ── Account created success card ── */}
                          {createdAccountInfo?.reqId === req.id && (
                            <div className="mb-2.5 p-3 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/30 rounded-xl">
                              <div className="flex items-center gap-1.5 mb-2">
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-[12px] font-medium text-emerald-700 dark:text-emerald-300">Account created</span>
                              </div>
                              <div className="space-y-1.5 mb-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] text-emerald-600/60 dark:text-emerald-400/50 uppercase tracking-wider w-14">Email</span>
                                  <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono">{createdAccountInfo.email}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] text-emerald-600/60 dark:text-emerald-400/50 uppercase tracking-wider w-14">Reset</span>
                                  <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                                    {createdAccountInfo.resetSent ? 'Password reset email sent' : 'Reset email failed to send'}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 mb-2">
                                <button
                                  onClick={() => resendResetEmail(req.id, createdAccountInfo.email)}
                                  disabled={resendingResetId === req.id}
                                  className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/30 rounded-md hover:bg-emerald-200 dark:hover:bg-emerald-900/50 active:scale-[0.98] transition-all disabled:opacity-50"
                                >
                                  {resendingResetId === req.id ? (
                                    <Loader className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Mail className="w-3 h-3" />
                                  )}
                                  {resendingResetId === req.id ? 'Sending…' : 'Resend Reset Email'}
                                </button>
                              </div>
                              <p className="text-[10px] text-emerald-600/70 dark:text-emerald-400/50">
                                {req.name} will receive an email to set their own password.
                              </p>
                            </div>
                          )}
                          {/* ── Action buttons ── */}
                          <div className="flex items-center gap-2">
                            {/* Create Account button — hidden once created */}
                            {isSuperAdmin && createdAccountInfo?.reqId !== req.id && (
                              <button
                                onClick={() => createAccountForRequest(req)}
                                disabled={
                                  creatingAccountId === req.id ||
                                  (scopeSelections[req.id] || new Set(req.mosqueIds || [])).size === 0
                                }
                                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg border transition-all active:scale-[0.98] disabled:opacity-50 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/30"
                              >
                                {creatingAccountId === req.id ? (
                                  <Loader className="w-3 h-3 animate-spin" />
                                ) : (
                                  <KeyRound className="w-3 h-3" />
                                )}
                                {creatingAccountId === req.id ? 'Creating…' : 'Create Account'}
                              </button>
                            )}
                            {/* Email link */}
                            {(() => {
                              const joinUrl = SITE_URL + '/join';
                              const bodyLines = createdAccountInfo?.reqId === req.id
                                ? [
                                    'Assalamu alaykum ' + req.name + ',',
                                    '',
                                    'Your contributor account for Dāimūn has been created!',
                                    '',
                                    'You should have received a separate email to set your password.',
                                    'If you don\'t see it, check your spam folder or let me know and I\'ll resend it.',
                                    '',
                                    'Once your password is set, log in at: ' + SITE_URL,
                                    '',
                                    'JazakAllahu khairan for helping keep iqama times accurate for our community.',
                                  ]
                                : [
                                    'Assalamu alaykum ' + req.name + ',',
                                    '',
                                    'Your request for contributor access has been approved!',
                                    '',
                                    'Set up your account here:',
                                    joinUrl,
                                    '',
                                    'Use the email you requested access with (' + req.email + ').',
                                    '',
                                    'JazakAllahu khairan for helping keep iqama times accurate for our community.',
                                  ];
                              const mailHref = 'mailto:' + req.email + '?subject=' + encodeURIComponent('Dāimūn Access Approved') + '&body=' + encodeURIComponent(bodyLines.join('\n'));
                              return (
                                <a
                                  href={mailHref}
                                  className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/30 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-950/30 active:scale-[0.98] transition-all"
                                >
                                  <Mail className="w-3 h-3" />
                                  Email
                                </a>
                              );
                            })()}
                            <button
                              onClick={() => dismissAccessRequest(req.id)}
                              disabled={dismissingRequestId === req.id}
                              className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-gray-600 dark:text-white/60 bg-gray-50 dark:bg-white/[0.04] border border-gray-200 dark:border-white/[0.08] rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.08] active:scale-[0.98] transition-all disabled:opacity-50"
                            >
                              {dismissingRequestId === req.id ? (
                                <Loader className="w-3 h-3 animate-spin" />
                              ) : (
                                <Trash2 className="w-3 h-3" />
                              )}
                              Dismiss
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Hidden mounts to keep counts accurate */}
          {expandedSection !== 'reports' && (
            <div style={{ display: 'none' }}>
              <CorrectionInbox mosques={scopedMosques} accessToken={accessToken} onEditMosque={onEditMosque} hideHeader onCountChange={handleCorrectionCountChange} />
            </div>
          )}
          {expandedSection !== 'bugs' && (
            <div style={{ display: 'none' }}>
              <BugReportInbox accessToken={accessToken} hideHeader onCountChange={handleBugCountChange} />
            </div>
          )}
        </motion.div>



        {/* Masjid List */}
        <motion.div {...stagger(0.15)}>
          <div className="flex items-center justify-between px-1 mb-3">
            <h3 className="text-sm font-medium text-gray-500 dark:text-white/40">Your Masajid</h3>
            {isSuperAdmin && (
              <button
                onClick={onAddMosque}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/30 rounded-xl hover:bg-emerald-100 dark:hover:bg-emerald-950/40 active:scale-95 transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Masjid
              </button>
            )}
          </div>
          {showRegionTabs && (
            <div role="tablist" aria-label="Region" className="grid grid-cols-2 gap-1 p-1 mb-3 rounded-2xl bg-gray-100 dark:bg-white/[0.06]">
              {REGIONS.map(r => {
                const active = adminRegion === r.key;
                return (
                  <button
                    key={r.key}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setAdminRegion(r.key)}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-[14px] font-semibold transition ${active ? 'bg-white dark:bg-[#2A2A2A] text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-white/45 hover:text-gray-700 dark:hover:text-white/70'}`}
                  >
                    {r.label}
                    <span className={`text-[12px] font-medium tabular-nums ${active ? 'text-gray-400 dark:text-white/40' : 'text-gray-400 dark:text-white/30'}`}>{regionCounts[r.key]}</span>
                  </button>
                );
              })}
            </div>
          )}
          {/* Search Bar */}
          {visibleMosques.length > 2 && (
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-white/30 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={showRegionTabs ? 'Search all masajid...' : 'Search masajid...'}
                className="w-full pl-9 pr-8 py-2.5 bg-white dark:bg-[#1C1C1C] border border-gray-200 dark:border-white/[0.1] rounded-2xl text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-gray-900/10 dark:focus:ring-white/20 transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-100 dark:hover:bg-white/[0.08] rounded-full transition-colors"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5 text-gray-400 dark:text-white/30" />
                </button>
              )}
            </div>
          )}
          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
            {(() => {
              const filteredMosques = searchQuery.trim()
                ? visibleMosques.filter(m =>
                    m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                    m.address.toLowerCase().includes(searchQuery.toLowerCase())
                  )
                : visibleMosques.filter(inRegion); // a search looks in both regions

              if (filteredMosques.length === 0 && searchQuery.trim()) {
                return (
                  <div className="bg-white dark:bg-[#1C1C1C] rounded-2xl border border-gray-200 dark:border-white/[0.1] p-6 text-center lg:col-span-2">
                    <Search className="w-6 h-6 text-gray-300 dark:text-white/15 mx-auto mb-2" />
                    <p className="text-sm text-gray-500 dark:text-white/40">No masajid match &ldquo;{searchQuery}&rdquo;</p>
                  </div>
                );
              }

              return filteredMosques.map((mosque, idx) => {
                return (
                  <motion.div key={mosque.id} {...stagger(0.12 + Math.min(idx * 0.04, 0.6))}>
                  <MosqueQuickCard
                    mosque={mosque}
                    admins={isSuperAdmin ? adminsByMosque.get(mosque.id) : undefined}
                    isFirst={idx === 0}
                    onEdit={() => onEditMosque(mosque)}
                    onHide={() => {
                      setHiddenMosqueIds(prev => {
                        const next = new Set(prev);
                        next.add(mosque.id);
                        localStorage.setItem('admin-hidden-mosques', JSON.stringify([...next]));
                        return next;
                      });
                    }}
                    onToggleUserVisibility={() => requestToggleUserVisibility(mosque)}
                    isTogglingVisibility={togglingVisibilityId === mosque.id}
                  />
                  </motion.div>
                );
              });
            })()}
          </div>
        </motion.div>

        {/* Quick tools: square tiles */}
        <motion.div {...stagger(0.16)}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              onClick={onAddJanaza}
              className="aspect-square flex flex-col items-start justify-between p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-gray-200 dark:border-white/[0.1] text-left hover:border-purple-300 dark:hover:border-purple-500/40 active:scale-[0.98] transition"
            >
              <span className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-500/10"><Megaphone className="w-5 h-5 text-purple-600 dark:text-purple-400" /></span>
              <span>
                <span className="block text-[15px] font-semibold text-gray-900 dark:text-white">Announce janaza</span>
                <span className="block mt-0.5 text-[12px] leading-snug text-gray-500 dark:text-white/45">Let the community know</span>
              </span>
            </button>
            <button
              onClick={() => setShowAnalytics((v) => !v)}
              aria-expanded={showAnalytics}
              className={`aspect-square flex flex-col items-start justify-between p-4 rounded-2xl border text-left active:scale-[0.98] transition ${showAnalytics ? 'bg-blue-50 dark:bg-blue-500/10 border-blue-300 dark:border-blue-500/40' : 'bg-white dark:bg-[#1C1C1C] border-gray-200 dark:border-white/[0.1] hover:border-blue-300 dark:hover:border-blue-500/40'}`}
            >
              <span className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/10"><BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" /></span>
              <span>
                <span className="block text-[15px] font-semibold text-gray-900 dark:text-white">Analytics</span>
                <span className="block mt-0.5 text-[12px] leading-snug text-gray-500 dark:text-white/45">{showAnalytics ? 'Tap to close' : 'Visitors & top pages'}</span>
              </span>
            </button>
          </div>
          {showAnalytics && (
            <div className="mt-3">
              <AnalyticsSection accessToken={accessToken} defaultExpanded hideHeader />
            </div>
          )}
        </motion.div>

        {/* Cross-Masjid Comparison — color-coded by deviation from median */}
        {compareMosques.length > 1 && (() => {
          const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
          const PRAYER_LABELS = ['Fajr', 'Dhuhr', 'Asr', 'Mgrb', 'Isha'];

          // Pre-compute all iqama calc results once
          const calcMap = new Map<string, ReturnType<typeof calculateIqamaTimes>>();
          compareMosques.forEach(m => {
            calcMap.set(m.id, calculateIqamaTimes(
              m.latitude, m.longitude, m.iqamaTimes, new Date(),
              m.calculationMethod || 'NorthAmerica', m.asrMethod || 'Standard',
              m.scheduledTimeChanges
            ));
          });

          // For each prayer, collect offered iqama times in minutes → compute median
          const medians: Record<string, number> = {};
          PRAYERS.forEach(prayer => {
            const mins: number[] = [];
            compareMosques.forEach(m => {
              const offered = !m.offeredPrayers || m.offeredPrayers.length === 0 || m.offeredPrayers.includes(prayer);
              if (offered) {
                const calc = calcMap.get(m.id);
                if (calc) {
                  const t = timeToMinutes(calc[prayer].iqama);
                  if (t > 0) mins.push(t);
                }
              }
            });
            if (mins.length > 0) {
              mins.sort((a, b) => a - b);
              const mid = Math.floor(mins.length / 2);
              medians[prayer] = mins.length % 2 === 0 ? (mins[mid - 1] + mins[mid]) / 2 : mins[mid];
            }
          });

          // Deviation → color tier
          const getCellColor = (prayer: string, iqamaStr: string) => {
            const median = medians[prayer];
            if (median === undefined) return { bg: '', text: 'text-gray-600 dark:text-white/60', label: 'close' as const };
            const mins = timeToMinutes(iqamaStr);
            if (mins === 0) return { bg: '', text: 'text-gray-600 dark:text-white/60', label: 'close' as const };
            const diff = Math.abs(mins - median);
            if (diff <= 5)  return { bg: 'bg-emerald-50/80 dark:bg-emerald-500/[0.08]', text: 'text-emerald-700 dark:text-emerald-400', label: 'close' as const };
            if (diff <= 15) return { bg: 'bg-amber-50/80 dark:bg-amber-500/[0.08]', text: 'text-amber-700 dark:text-amber-400', label: 'moderate' as const };
            return { bg: 'bg-red-50/80 dark:bg-red-500/[0.08]', text: 'text-red-700 dark:text-red-400', label: 'outlier' as const };
          };

          const hasMultipleMethods = new Set(compareMosques.map(m => m.calculationMethod || 'NorthAmerica')).size > 1;
          const outlierCount = compareMosques.reduce((n, m) => n + PRAYERS.filter(pr => {
            const offered = !m.offeredPrayers || m.offeredPrayers.length === 0 || m.offeredPrayers.includes(pr);
            return offered && getCellColor(pr, calcMap.get(m.id)![pr].iqama).label === 'outlier';
          }).length, 0);

          return (
            <motion.div {...stagger(0.18)} data-onboard="comparison" className="bg-white dark:bg-[#1C1C1C] rounded-2xl border border-gray-200 dark:border-white/[0.1] overflow-hidden">
              <button onClick={() => setShowComparison((v) => !v)} aria-expanded={showComparison} className={`w-full p-4 text-left ${showComparison ? 'border-b border-gray-100 dark:border-white/[0.06]' : ''}`}>
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-gray-500 dark:text-white/50" />
                  <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white">Compare iqama times</h3>
                  <ChevronDown className={`w-4 h-4 ml-auto text-gray-400 dark:text-white/40 transition-transform ${showComparison ? 'rotate-180' : ''}`} />
                </div>
                <p className="text-[13px] text-gray-500 dark:text-white/45 mt-1">
                  {showRegionTabs && `${REGIONS.find(r => r.key === adminRegion)!.label}: `}
                  {outlierCount > 0
                    ? `${outlierCount} time${outlierCount !== 1 ? 's are' : ' is'} more than 15 min from the other masajid`
                    : 'Your times line up with the other masajid'}
                </p>
              </button>
              {showComparison && (<>
              <div className="px-4 pt-3">
                <p className="text-[12px] text-gray-500 dark:text-white/40">Color shows how far each time is from the middle (median) time for that prayer.</p>
                {hasMultipleMethods && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1.5">
                    Different adhan calculation methods in use — gaps may vary naturally
                  </p>
                )}
              </div>
              <div className="overflow-x-auto mt-2">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-100 dark:border-white/[0.06]">
                      <th className="text-left text-[11px] font-medium text-gray-400 dark:text-white/30 uppercase tracking-wider py-2.5 px-4">Masjid</th>
                      {PRAYER_LABELS.map(p => (
                        <th key={p} className="text-center text-[11px] font-medium text-gray-400 dark:text-white/30 uppercase tracking-wider py-2.5 px-2">{p}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {compareMosques.map((mosque, idx) => {
                      const calc = calcMap.get(mosque.id)!;
                      return (
                        <tr 
                          key={mosque.id} 
                          className={`${idx < compareMosques.length - 1 ? 'border-b border-gray-50 dark:border-white/[0.03]' : ''}`}
                        >
                          <td className="py-2.5 px-4">
                            <span className="text-[12px] font-medium text-gray-700 dark:text-white/70 truncate block max-w-[120px] lg:max-w-[240px]">
                              {mosque.name}
                            </span>
                            {mosque.temporarilyHidden && (
                              <span className="text-[10px] text-orange-500 dark:text-orange-400 block">Hidden from users</span>
                            )}
                            {hasMultipleMethods && (
                              <span className="text-[10px] text-gray-400 dark:text-white/25 block">
                                {(mosque.calculationMethod || 'ISNA').replace('NorthAmerica', 'ISNA').replace('MuslimWorldLeague', 'MWL').replace('Egyptian', 'Egypt')}
                              </span>
                            )}
                          </td>
                          {PRAYERS.map(prayer => {
                            const isOffered = !mosque.offeredPrayers || mosque.offeredPrayers.length === 0 || mosque.offeredPrayers.includes(prayer);
                            if (!isOffered) {
                              return (
                                <td key={prayer} className="text-center py-2.5 px-2">
                                  <span className="text-[12px] font-mono block text-gray-300 dark:text-white/15">—</span>
                                </td>
                              );
                            }
                            const color = getCellColor(prayer, calc[prayer].iqama);
                            return (
                              <td key={prayer} className={`text-center py-2.5 px-1`}>
                                <div className={`rounded-lg px-1 py-1 ${color.bg}`}>
                                  <span className={`text-[12px] font-mono block ${color.text}`}>
                                    {calc[prayer].iqama}
                                  </span>
                                  <span className="text-[10px] text-gray-400 dark:text-white/25 font-mono block">
                                    {calc[prayer].adhan}
                                  </span>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {/* Legend */}
              <div className="px-4 py-3 border-t border-gray-100 dark:border-white/[0.06] flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span className="text-[10px] text-gray-400 dark:text-white/30 uppercase tracking-wider">Key</span>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-200 dark:bg-emerald-500/30 flex-shrink-0" />
                  <span className="text-[11px] text-gray-500 dark:text-white/45">Within 5 min</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 dark:bg-amber-500/30 flex-shrink-0" />
                  <span className="text-[11px] text-gray-500 dark:text-white/45">5–15 min off</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-200 dark:bg-red-500/30 flex-shrink-0" />
                  <span className="text-[11px] text-gray-500 dark:text-white/45">&gt;15 min off</span>
                </div>
                <span className="text-[10px] text-gray-400 dark:text-white/25 ml-auto">vs. group median</span>
              </div>
              </>)}
            </motion.div>
          );
        })()}

        {/* Hidden Masajid Section */}
        {hiddenMosques.length > 0 && (
          <motion.div {...stagger(0.21)}>
            <button
              onClick={() => setShowHiddenSection(!showHiddenSection)}
              className="flex items-center gap-2 px-1 mb-3 group"
            >
              <EyeOff className="w-3.5 h-3.5 text-gray-400 dark:text-white/30" />
              <span className="text-sm font-medium text-gray-400 dark:text-white/30 group-hover:text-gray-500 dark:group-hover:text-white/40 transition-colors">
                {hiddenMosques.length} hidden {hiddenMosques.length !== 1 ? 'masajid' : 'masjid'}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-gray-400 dark:text-white/30 transition-transform ${showHiddenSection ? 'rotate-180' : ''}`} />
            </button>
            {showHiddenSection && (
              <div className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
                {hiddenMosques.map(mosque => (
                  <div
                    key={mosque.id}
                    className={`flex items-center justify-between gap-3 py-2.5 px-4 bg-white dark:bg-[#1C1C1C] border rounded-2xl ${mosque.temporarilyHidden ? 'border-orange-300 dark:border-orange-700/40' : 'border-gray-200 dark:border-white/[0.1]'}`}
                  >
                    <div className="flex-1 min-w-0">
                      <span className="text-sm text-gray-500 dark:text-white/50 truncate block">{mosque.name}</span>
                      {mosque.temporarilyHidden && (
                        <span className="text-[11px] text-orange-500 dark:text-orange-400">Hidden from users</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onEditMosque(mosque)}
                        className="p-1.5 hover:bg-gray-100 dark:hover:bg-white/[0.08] rounded-lg transition-colors active:scale-95"
                        aria-label="Edit mosque"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-gray-400 dark:text-white/30" />
                      </button>
                      <button
                        onClick={() => {
                          setHiddenMosqueIds(prev => {
                            const next = new Set(prev);
                            next.delete(mosque.id);
                            localStorage.setItem('admin-hidden-mosques', JSON.stringify([...next]));
                            return next;
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium text-gray-600 dark:text-white/60 hover:bg-gray-100 dark:hover:bg-white/[0.08] rounded-lg transition-colors active:scale-95"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Show
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* Manage Scopes — super admin only */}
        {isSuperAdmin && (
          <motion.div {...stagger(0.33)}>
            <div className="bg-white dark:bg-[#1C1C1C] rounded-2xl border border-gray-200 dark:border-white/[0.1] overflow-hidden">
              <button
                onClick={() => {
                  const next = !showManageScopes;
                  setShowManageScopes(next);
                  if (next && allScopes.length === 0) fetchAllScopes();
                }}
                className="w-full flex items-center justify-between p-4 hover:bg-gray-50 dark:hover:bg-white/[0.02] transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-amber-50 dark:bg-amber-950/30 rounded-xl">
                    <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div className="text-left">
                    <p className="text-[13px] font-medium text-gray-900 dark:text-white">Contributor Scopes</p>
                    <p className="text-[11px] text-gray-400 dark:text-white/30">Manage which masjids each contributor can see</p>
                  </div>
                </div>
                <ChevronDown className={`w-4 h-4 text-gray-400 dark:text-white/30 transition-transform ${showManageScopes ? 'rotate-180' : ''}`} />
              </button>

              {showManageScopes && (
                <div className="border-t border-gray-100 dark:border-white/[0.06] p-4">
                  {scopesLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader className="w-5 h-5 text-gray-400 dark:text-white/30 animate-spin" />
                    </div>
                  ) : allScopes.length === 0 ? (
                    <div className="text-center py-8">
                      <ShieldCheck className="w-8 h-8 text-gray-200 dark:text-white/10 mx-auto mb-2" />
                      <p className="text-sm text-gray-500 dark:text-white/40">No contributor scopes configured</p>
                      <p className="text-[11px] text-gray-400 dark:text-white/25 mt-1">Scopes are created when you approve an access request</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {allScopes.map((scope: any) => {
                        const isEditing = editingScopeEmail === scope.email;
                        const isActionLoading = scopeActionLoading === scope.email;
                        const scopedNames = (scope.allowedMosqueIds || []).map((id: string) => {
                          const m = mosques.find(m => m.id === id);
                          return m ? m.name : id;
                        });

                        return (
                          <div
                            key={scope.email}
                            className="rounded-xl border border-gray-200/60 dark:border-white/[0.06] bg-gray-50/50 dark:bg-white/[0.02] overflow-hidden"
                          >
                            <div className="p-3">
                              <div className="flex items-start justify-between gap-2 mb-2">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <Mail className="w-3 h-3 text-gray-400 dark:text-white/30 flex-shrink-0" />
                                    <span className="text-[12px] font-medium text-gray-700 dark:text-white/70 truncate">{scope.email}</span>
                                  </div>
                                  {scope.updatedAt && (
                                    <p className="text-[10px] text-gray-400 dark:text-white/20 mt-0.5 ml-[18px]">
                                      Updated {new Date(scope.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <button
                                    onClick={() => {
                                      if (isEditing) {
                                        setEditingScopeEmail(null);
                                      } else {
                                        setEditingScopeEmail(scope.email);
                                        setEditingScopeIds(new Set(scope.allowedMosqueIds || []));
                                      }
                                    }}
                                    className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
                                    title="Edit scope"
                                  >
                                    <Pencil className="w-3 h-3 text-gray-400 dark:text-white/30" />
                                  </button>
                                  <button
                                    onClick={() => removeScope(scope.email)}
                                    disabled={isActionLoading}
                                    className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors disabled:opacity-50"
                                    title="Remove scope (grant full access)"
                                  >
                                    {isActionLoading ? (
                                      <Loader className="w-3 h-3 animate-spin text-gray-400 dark:text-white/30" />
                                    ) : (
                                      <ShieldOff className="w-3 h-3 text-gray-400 dark:text-white/30 hover:text-red-500 dark:hover:text-red-400" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              {/* Current assigned masjids */}
                              {!isEditing && (
                                <div className="flex flex-wrap gap-1 ml-[18px]">
                                  {scopedNames.map((name: string, i: number) => (
                                    <span
                                      key={i}
                                      className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/20 px-1.5 py-0.5 rounded-full"
                                    >
                                      <Building2 className="w-2.5 h-2.5" />
                                      {name}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* Editing mode */}
                              {isEditing && (
                                <div className="mt-2 pt-2 border-t border-gray-100 dark:border-white/[0.05]">
                                  <MasjidScopeDropdown
                                    mosques={mosques}
                                    selectedIds={editingScopeIds}
                                    onToggle={(mosqueId) => {
                                      const next = new Set(editingScopeIds);
                                      if (next.has(mosqueId)) next.delete(mosqueId);
                                      else next.add(mosqueId);
                                      setEditingScopeIds(next);
                                    }}
                                    label="Select masjids..."
                                  />
                                  <div className="flex gap-2 mt-2.5">
                                    <button
                                      onClick={() => updateExistingScope(scope.email, editingScopeIds)}
                                      disabled={editingScopeIds.size === 0 || isActionLoading}
                                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/30 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-950/30 active:scale-[0.98] transition-all disabled:opacity-50"
                                    >
                                      {isActionLoading ? <Loader className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                      Save
                                    </button>
                                    <button
                                      onClick={() => setEditingScopeEmail(null)}
                                      className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-gray-500 dark:text-white/50 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.08] rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.06] active:scale-[0.98] transition-all"
                                    >
                                      <X className="w-3 h-3" />
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Refresh button */}
                      <button
                        onClick={fetchAllScopes}
                        disabled={scopesLoading}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-medium text-gray-500 dark:text-white/40 hover:bg-gray-50 dark:hover:bg-white/[0.03] rounded-lg transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${scopesLoading ? 'animate-spin' : ''}`} />
                        Refresh
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* Sign-up lists — super admin only */}
        {isSuperAdmin && (
          <motion.div {...stagger(0.36)} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <DeedsInterestSection />
            <EarlyAccessSection />
          </motion.div>
        )}

        {/* Footer spacing */}
        <div className="h-8" />
        </>
        )}
      </div>

      {/* Admin Help Chat FAB */}
      <AdminHelpChat
        mosques={scopeLoaded ? (adminScope ? mosques.filter(m => adminScope.includes(m.id)) : mosques) : mosques}
        accessToken={accessToken}
        onRefresh={onRefresh}
      />

      {/* Confirm Hide from Users Dialog */}
      {confirmHideMosque && (
        <div
          className="fixed inset-0 bg-black/50 dark:bg-black/70 flex items-center justify-center p-4 z-50"
          onClick={(e) => { if (e.target === e.currentTarget) setConfirmHideMosque(null); }}
        >
          <div className="bg-white dark:bg-[#1C1C1C] rounded-2xl max-w-sm w-full shadow-2xl overflow-hidden">
            <div className="px-6 pt-6 pb-4 flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-orange-50 dark:bg-orange-950/40 flex items-center justify-center mb-4">
                <EyeOff className="w-6 h-6 text-orange-500 dark:text-orange-400" />
              </div>
              <h3 className="text-gray-900 dark:text-white text-lg">Hide from users?</h3>
              <p className="text-gray-500 dark:text-white/50 text-sm mt-1.5">
                <span className="font-medium text-gray-700 dark:text-white/70">{confirmHideMosque.name}</span> will be temporarily hidden from the public listing. You can restore it at any time.
              </p>
            </div>
            <div className="px-6 pb-6 flex gap-3">
              <button
                onClick={() => setConfirmHideMosque(null)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-white/[0.1] text-gray-700 dark:text-white/70 hover:bg-gray-50 dark:hover:bg-white/[0.06] transition-colors active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                onClick={() => executeToggleUserVisibility(confirmHideMosque)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-orange-500 dark:bg-orange-600 text-white hover:bg-orange-600 dark:hover:bg-orange-700 transition-colors active:scale-[0.98]"
              >
                Hide
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}