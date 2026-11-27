import { useState } from 'react';
import { lookupZip, saveZip, type ZipLocation } from '../utils/zipLocation';

/** A one-line "ZIP code → Go" form. Saves the ZIP on this device and reports the location. */
export function ZipLocationForm({ onLocated, initialZip = '', autoFocus = false }: { onLocated: (z: ZipLocation) => void; initialZip?: string; autoFocus?: boolean }) {
  const [zip, setZip] = useState(initialZip);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{5}$/.test(zip)) { setError('Enter a 5-digit ZIP code'); return; }
    setBusy(true);
    const found = await lookupZip(zip).catch(() => null);
    setBusy(false);
    if (!found) { setError('We only know Florida ZIP codes for now'); return; }
    setError('');
    saveZip(found);
    onLocated(found);
  };

  return (
    <form onSubmit={submit} className="w-full">
      <div className="flex gap-2">
        <input
          value={zip}
          onChange={(e) => { setZip(e.target.value.replace(/\D/g, '').slice(0, 5)); setError(''); }}
          inputMode="numeric"
          autoComplete="postal-code"
          enterKeyHint="go"
          maxLength={5}
          placeholder="ZIP code"
          aria-label="ZIP code"
          autoFocus={autoFocus}
          aria-invalid={!!error}
          // 16px stops iOS Safari zooming in on focus
          className="w-28 px-3 py-1.5 rounded-lg bg-white dark:bg-white/[0.08] border border-gray-200 dark:border-white/[0.12] text-[16px] tabular-nums text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-white/35 outline-none focus:ring-2 focus:ring-blue-500/40"
        />
        <button
          type="submit"
          disabled={busy || zip.length !== 5}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-900 dark:bg-white text-white dark:text-gray-900 disabled:opacity-40 active:scale-[0.98] transition"
        >
          {busy ? '…' : 'Use ZIP'}
        </button>
      </div>
      {error && <p className="mt-1.5 text-[12px] text-rose-600 dark:text-rose-400" role="alert">{error}</p>}
    </form>
  );
}
