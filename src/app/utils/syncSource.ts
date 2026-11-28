/** Where a masjid's auto-synced iqama times come from: a readable name and the exact page. */

export type SyncProvider = 'themasjidapp' | 'athanplus' | 'masjidbox' | 'mawaqit' | 'icopc' | 'mohid';

export const SYNC_PROVIDER_NAME: Record<SyncProvider, string> = {
  themasjidapp: 'themasjidapp.org',
  athanplus: 'AthanPlus',
  masjidbox: 'MasjidBox',
  mawaqit: 'Mawaqit',
  icopc: "ICOPC's app",
  mohid: 'Mohid',
};

/** Same pages the server reads (supabase/functions/server/timesync.ts → sourceUrl) */
export function syncSourceUrl(s: { provider: SyncProvider; id: string }): string {
  const id = encodeURIComponent(s.id);
  if (s.provider === 'themasjidapp') return `https://themasjidapp.org/${id}/prayers`;
  if (s.provider === 'masjidbox') return `https://masjidbox.com/prayer-times/${id}`;
  if (s.provider === 'mawaqit') return `https://mawaqit.net/en/${id}`;
  if (s.provider === 'icopc') return 'https://app.icopc.org/#prayers';
  if (s.provider === 'mohid') return `https://us.mohid.co/${s.id.split('.').map(encodeURIComponent).join('/')}`;
  return `https://timing.athanplus.com/masjid/widgets/monthly?masjid_id=${id}&theme=2`;
}

/** Prayers the sync can follow (Maghrib follows sunset, so it isn't synced) */
export const SYNCED_PRAYERS = ['fajr', 'dhuhr', 'asr', 'isha'] as const;
