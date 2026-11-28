import { RefreshCw, ExternalLink, ChevronRight } from 'lucide-react';
import type { Mosque } from '../App';
import { SYNC_PROVIDER_NAME, SYNCED_PRAYERS, syncSourceUrl } from '../utils/syncSource';

const LABEL: Record<string, string> = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', isha: 'Isha' };

/**
 * Top of the edit page when this masjid's iqama times update automatically:
 * where they come from (with a link), which prayers follow it, and that the
 * admin's own edits are kept.
 */
export function AutoSyncBanner({ mosque, onManage }: { mosque: Mosque; onManage: () => void }) {
  const sync = mosque.timeSync;
  if (!sync?.enabled || !sync.source) return null;
  const source = sync.source;
  const ignored = new Set(sync.ignore || []);
  const following = SYNCED_PRAYERS.filter((p) => !ignored.has(p)).map((p) => LABEL[p]);
  const notFollowing = SYNCED_PRAYERS.filter((p) => ignored.has(p)).map((p) => LABEL[p]);
  const lastChange = mosque.autoUpdatedAt
    ? new Date(mosque.autoUpdatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : null;

  return (
    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/25 bg-emerald-50 dark:bg-emerald-500/[0.08] p-4">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 flex-shrink-0">
          <RefreshCw className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-emerald-900 dark:text-emerald-200">Iqama times update automatically</h2>
          <p className="mt-1 text-[14px] leading-relaxed text-emerald-900/80 dark:text-emerald-100/75">
            Daimun follows this masjid’s timetable on{' '}
            <a
              href={syncSourceUrl(source)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300 underline underline-offset-2"
            >
              {SYNC_PROVIDER_NAME[source.provider]} <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {' '}and changes {following.length ? following.join(', ') : 'no prayers'} to match it, with a heads-up the day before.
          </p>
          <ul className="mt-2 space-y-1 text-[13px] text-emerald-900/75 dark:text-emerald-100/65">
            {notFollowing.length > 0 && <li>• {notFollowing.join(', ')} {notFollowing.length > 1 ? 'are' : 'is'} set by hand here, not synced.</li>}
            <li>• Maghrib and Jumuah are always set here.</li>
            <li>• Anything you change below is kept. The sync won’t undo it.</li>
            {lastChange && <li>• Last automatic change: {lastChange}.</li>}
          </ul>
          <button
            type="button"
            onClick={onManage}
            className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-emerald-800 dark:text-emerald-300"
          >
            Manage auto-sync <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
