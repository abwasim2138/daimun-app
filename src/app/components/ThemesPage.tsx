import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, Check, MapPin, Moon, Share2, Sun, Sunrise, Sunset } from 'lucide-react';
import { SITE_URL } from '../utils/api';
import { searchCities, type City } from '../utils/citySearch';
import { TAMPA, dayAt, liveDay, methodFor, type NextUp, type Place } from '../utils/liveDay';
import { cachedLocation, locationAlreadyAllowed, requestLocation } from '../utils/userLocation';
import { AppStoreBadge } from './AppStoreBadge';
import {
  SKY_WINDOWS, THEMES, THEMES_RELEASED, lookFor, type AppTheme, type Look, type SkyWindow, type ThemeId,
} from '../content/themes';

const DOTO = "'Doto', 'Exo 2', sans-serif";
const icon = (id: ThemeId, dark = false) => `/themes/icon-${id}${dark ? '-dark' : ''}.webp`;

const ICON: Record<string, typeof Sun> = { Fajr: Moon, Sunrise, Dhuhr: Sun, Asr: Sun, Maghrib: Sunset, Isha: Moon };

/** Expected first day of the next Ramaḍān, as in the app. The card hides once it begins. */
const RAMADAN = new Date(2027, 1, 8, 12);

function pattern(look: Look): CSSProperties {
  if (look.pattern === 'grid') {
    const l = (deg: number, a: number) => `linear-gradient(${deg}deg, rgba(255,255,255,${a}) 1px, transparent 1px)`;
    return {
      backgroundImage: [l(90, 0.09), l(0, 0.09), l(90, 0.04), l(0, 0.04)].join(','),
      backgroundSize: '80px 80px, 80px 80px, 16px 16px, 16px 16px',
    };
  }
  if (look.pattern === 'dots') {
    return { backgroundImage: 'radial-gradient(rgba(255,255,255,.07) 1px, transparent 1.3px)', backgroundSize: '9px 9px' };
  }
  return {};
}

const surface = (look: Look): CSSProperties => ({ backgroundColor: look.bg, ...pattern(look) });
const bigTime = (look: Look): CSSProperties =>
  look.dotNumbers ? { fontFamily: DOTO, fontWeight: 900, letterSpacing: '-0.02em' } : { fontWeight: 700, letterSpacing: '-0.02em' };

/** A big time. Doto draws a colon as two little crosses ("6‡53"), so in the
 *  dot-matrix theme the colon is two plain squares, as in the app. */
function Time({ look, text }: { look: Look; text: string }) {
  if (!look.dotNumbers) return <>{text}</>;
  const [h, rest] = text.split(':');
  const square = (top: string): CSSProperties => ({ position: 'absolute', left: '0.205em', bottom: top, width: '0.09em', height: '0.09em', background: 'currentColor' });
  return (
    <>
      {h}
      <span style={{ position: 'relative', display: 'inline-block', width: '0.6em', height: 0 }}>
        <span style={square('0.405em')} /><span style={square('0.205em')} />
      </span>
      {rest}
    </>
  );
}

function Wordmark({ look, size }: { look: Look; size: number }) {
  return (
    <span
      style={{
        fontFamily: DOTO, fontWeight: 900, fontSize: size, lineHeight: 1.1, letterSpacing: '0.04em',
        backgroundImage: look.wordmark, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
      }}
    >
      Dāimūn
    </span>
  );
}

function Ring({ look, size, done, color, children }: { look: Look; size: number; done: number; color: string; children: ReactNode }) {
  const w = size * 0.085;
  const r = (size - w) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.18} strokeWidth={w} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round"
          strokeDasharray={`${c * done} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none" style={{ color: look.fg }}>
        {children}
      </div>
    </div>
  );
}

function Phone({ children, look, label }: { children: ReactNode; look: Look; label: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      className="w-[272px] h-[560px] rounded-[44px] p-[9px] flex-shrink-0"
      style={{ background: '#17171A', boxShadow: `0 0 0 1px ${look.dark ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.4)'}, 0 30px 60px -24px rgba(0,0,0,.55)` }}
    >
      <div className="relative w-full h-full rounded-[36px] overflow-hidden" aria-hidden="true">
        {children}
        <div className="absolute top-[10px] left-1/2 -translate-x-1/2 w-[78px] h-[22px] rounded-full bg-black" />
      </div>
    </div>
  );
}

function AppScreen({ look, n, place, ramadanIn }: { look: Look; n: NextUp; place: string; ramadanIn: number }) {
  return (
    <div className="absolute inset-0 px-4 pt-[46px]" style={{ ...surface(look), color: look.fg }}>
      <Wordmark look={look} size={23} />
      {ramadanIn > 0 && ramadanIn <= 60 && (
      <div
        className="mt-3 rounded-2xl px-3.5 py-3 flex items-center justify-between"
        style={{ background: `${look.card}${look.dark ? '1F' : '17'}`, border: `1px solid ${look.card}40` }}
      >
        <div>
          <div className="text-[9px] font-semibold tracking-[.12em]" style={{ color: look.card }}>RAMAḌĀN 1448</div>
          <div className="text-[13px] font-semibold mt-1">Ramaḍān approaches</div>
          <div className="text-[10px] mt-1" style={{ color: look.muted }}>Expected Mon, Feb 8.</div>
        </div>
        <Ring look={look} size={46} done={(60 - ramadanIn) / 60} color={look.card}><span className="text-[14px] font-bold">{ramadanIn}</span></Ring>
      </div>
      )}
      <div className="mt-2.5 rounded-[22px] px-4 py-4" style={{ background: look.hero, border: `1px solid ${look.accent}40` }}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[9px] font-semibold tracking-[.12em]" style={{ color: look.muted }}>NEXT UP</div>
            <div className="text-[13px] font-semibold mt-2">{n.name}</div>
            <div className="text-[27px] leading-none mt-1.5 whitespace-nowrap" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={n.time} /></div>
          </div>
          <Ring look={look} size={62} done={n.done} color={look.accent}><span className="text-[10px] font-semibold">{n.left}</span></Ring>
        </div>
        <div className="mt-3 pt-2.5 text-[11px]" style={{ borderTop: `1px solid ${look.border}`, color: look.fg2 }}>Adhan · {place}</div>
      </div>
      <div className="mt-2.5 rounded-[20px] px-3.5 py-1" style={{ background: look.surface, border: `1px solid ${look.border}` }}>
        {n.day.map(([name, time], i) => {
          const on = name === n.name;
          return (
            <div key={name} className="flex justify-between py-[7px] text-[12px]" style={{ borderTop: i ? `1px solid ${look.border}` : undefined, color: on ? look.fg : look.fg2, fontWeight: on ? 600 : 400 }}>
              <span>{name}</span>
              <span className="tabular-nums" style={{ color: on ? look.accent : undefined }}>{time}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HomeScreen({ look, theme, n, place }: { look: Look; theme: AppTheme; n: NextUp; place: string }) {
  const Icon = ICON[n.name];
  const card: CSSProperties = {
    ...surface(look), color: look.fg, boxShadow: `0 8px 20px -10px rgba(0,0,0,.5), inset 0 0 0 1px ${look.border}`,
  };
  const blank = look.dark ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.09)';
  return (
    <div
      className="absolute inset-0 px-[18px] pt-[52px]"
      style={{ background: `radial-gradient(120% 70% at 85% 0%, ${look.accent}66, transparent 70%), radial-gradient(110% 60% at 0% 100%, ${look.card}4D, transparent 70%), ${look.dark ? '#1C1C22' : '#F1EFEC'}` }}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="aspect-square rounded-[20px] p-3 flex flex-col" style={card}>
          <div className="flex items-center gap-1 text-[8.5px] font-semibold" style={{ color: look.fg2 }}>
            <MapPin className="w-2.5 h-2.5" style={{ color: look.accent }} />{place}
          </div>
          <div className="flex items-center gap-1 mt-1.5 text-[12px] font-semibold">
            <Icon className="w-3 h-3" style={{ color: look.accent }} />{n.name}
          </div>
          <div className="text-[19px] leading-tight whitespace-nowrap" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={n.time} /></div>
          <div className="mt-auto space-y-1">
            {n.after.map(([name, time]) => (
              <div key={name} className="flex justify-between text-[8.5px]" style={{ color: look.fg2 }}><span>{name}</span><span className="tabular-nums">{time}</span></div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 content-between">
          <div>
            <img src={icon(theme.id)} alt="" width={47} height={47} className="w-full aspect-square rounded-[23%]" />
            <div className="text-[8.5px] text-center mt-1 font-medium" style={{ color: look.dark ? '#fff' : '#222' }}>Daimūn</div>
          </div>
          {[0, 1, 2].map((i) => <div key={i} className="aspect-square rounded-[23%]" style={{ background: blank }} />)}
        </div>
      </div>
      <div className="mt-4 rounded-[20px] px-4 py-3.5 flex items-center justify-between" style={card}>
        <div>
          <div className="text-[9px] font-semibold tracking-[.1em]" style={{ color: look.muted }}>{n.name.toUpperCase()}</div>
          <div className="text-[25px] leading-tight whitespace-nowrap" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={n.time} /></div>
          <div className="text-[9.5px] mt-0.5" style={{ color: look.fg2 }}>Adhan · {place}</div>
        </div>
        <Ring look={look} size={56} done={n.done} color={look.accent}><span className="text-[10px] font-semibold">{n.left}</span></Ring>
      </div>
      <div className="mt-5 grid grid-cols-4 gap-x-4 gap-y-4">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="aspect-square rounded-[23%]" style={{ background: blank }} />)}
      </div>
    </div>
  );
}

/** Small picture of the prayer card in a theme's own colours. */
function Mini({ look, n }: { look: Look; n: NextUp }) {
  return (
    <div className="rounded-xl p-3" style={{ ...surface(look), boxShadow: `inset 0 0 0 1px ${look.border}` }} aria-hidden="true">
      <Wordmark look={look} size={15} />
      <div className="mt-2 rounded-lg px-2.5 py-2 flex items-center justify-between gap-1" style={{ background: look.hero, border: `1px solid ${look.accent}33` }}>
        <div>
          <div className="text-[10px] font-semibold" style={{ color: look.fg2 }}>{n.name}</div>
          <div className="text-[18px] leading-tight" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={n.time.split(' ')[0]} /></div>
        </div>
        <Ring look={look} size={26} done={n.done} color={look.accent}>{null}</Ring>
      </div>
    </div>
  );
}

function initialTheme(): ThemeId {
  const q = new URLSearchParams(window.location.search).get('theme');
  return THEMES.find((t) => t.id === q)?.id ?? 'sky';
}

type Locating = 'idle' | 'busy' | 'denied' | 'failed';

/** The visitor's place if they've already shared it, else Tampa; and the minute.
 *  Only `locate`, from a tap, can show the browser's location prompt. */
function usePlaceAndTime(): { place: Place; now: number; locating: Locating; locate: () => void; choose: (place: Place) => void; clearLocating: () => void } {
  const [locating, setLocating] = useState<Locating>('idle');
  const [place, setPlace] = useState<Place>(() => {
    const at = cachedLocation();
    return at ? { ...at, label: 'Near you' } : TAMPA;
  });
  const [now, setNow] = useState(() => Date.now());

  const locate = useCallback(async () => {
    setLocating('busy');
    const found = await requestLocation();
    if (found.ok) setPlace({ ...found.at, label: 'Near you' });
    setLocating(found.ok ? 'idle' : found.denied ? 'denied' : 'failed');
  }, []);

  useEffect(() => {
    if (cachedLocation()) return;
    let gone = false;
    void (async () => {
      if (!(await locationAlreadyAllowed()) || gone) return;
      const found = await requestLocation();
      if (!gone && found.ok) setPlace({ ...found.at, label: 'Near you' });
    })();
    return () => { gone = true; };
  }, []);

  useEffect(() => {
    let timer: number;
    const tick = () => {
      window.clearTimeout(timer);
      setNow(Date.now());
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    const wake = () => { if (!document.hidden) tick(); };
    tick();
    document.addEventListener('visibilitychange', wake);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', wake); };
  }, []);

  return { place, now, locating, locate, choose: setPlace, clearLocating: () => setLocating('idle') };
}

/** Suggests cities while typing. Return takes the first one. */
function CityForm({ look, note, onChoose }: { look: Look; note?: string; onChoose: (city: City) => void }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'none' | 'error'>('idle');
  const [cities, setCities] = useState<City[]>([]);
  const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

  // Wait for a pause in typing, and drop answers to text that has since changed
  useEffect(() => {
    if (text.trim().length < 3) { setCities([]); setState('idle'); return; }
    const stop = new AbortController();
    const timer = window.setTimeout(async () => {
      setState('busy');
      try {
        const found = await searchCities(text, stop.signal);
        if (stop.signal.aborted) return;
        setCities(found);
        setState(found.length ? 'idle' : 'none');
      } catch {
        if (!stop.signal.aborted) { setCities([]); setState('error'); }
      }
    }, 250);
    return () => { window.clearTimeout(timer); stop.abort(); };
  }, [text]);

  return (
    <div className="w-full max-w-sm flex flex-col gap-2.5">
      {note && <p>{note}</p>}
      <form onSubmit={(e) => { e.preventDefault(); if (state === 'idle' && cities[0]) onChoose(cities[0]); }}>
        <input
          value={text} onChange={(e) => setText(e.target.value)}
          autoFocus aria-label="City" placeholder="Start typing your city" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
          className={`w-full rounded-full px-5 py-2.5 text-[16px] ${focus}`}
          style={{ background: look.surface, border: `1px solid ${look.muted}`, color: look.fg }}
        />
      </form>
      {state === 'none' && <p>No city by that name. Check the spelling, or try a bigger city nearby.</p>}
      {state === 'error' && <p>City search isn’t working right now. Please try again.</p>}
      {cities.length > 0 && (
        <ul className="rounded-2xl overflow-hidden text-left" style={{ background: look.surface, border: `1px solid ${look.border}` }}>
          {cities.map((c, i) => (
            <li key={c.id} style={{ borderTop: i ? `1px solid ${look.border}` : undefined }}>
              <button onClick={() => onChoose(c)} className={`w-full text-left px-4 py-2.5 text-[15px] ${focus}`} style={{ color: look.fg }}>
                {c.label} <span style={{ color: look.muted }}>{c.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ThemesPage({ onBack }: { onBack: () => void }) {
  const [id, setId] = useState<ThemeId>(initialTheme);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  // Null follows the current prayer; tapping another in the Sky theme previews it
  const [preview, setPreview] = useState<SkyWindow | null>(null);
  const { place, now, locating, locate, choose, clearLocating } = usePlaceAndTime();
  const today = useMemo(() => {
    const here = liveDay(now, place);
    return here ? { ...here, place } : { ...liveDay(now, TAMPA)!, place: TAMPA };
  }, [now, place]);
  const [typing, setTyping] = useState(false);
  const sky = preview ?? today.live;
  const n = today.windows[sky];
  const ramadanIn = Math.round((RAMADAN.getTime() - dayAt(now, today.place.timeZone).getTime()) / 86_400_000);
  const [copied, setCopied] = useState(false);
  const theme = THEMES.find((t) => t.id === id)!;
  const look = useMemo(() => lookFor(id, dark, sky), [id, dark, sky]);

  useEffect(() => { document.title = 'Themes, widgets and app icons | Daimun'; window.scrollTo(0, 0); }, []);

  const pick = useCallback((next: ThemeId) => {
    setId(next);
    setPreview(null);
    // Keep the address shareable without adding a history entry per tap
    window.history.replaceState({}, '', `/themes?theme=${next}`);
  }, []);

  const share = useCallback(async () => {
    const url = `${SITE_URL}/themes?theme=${id}`;
    if (navigator.share) { try { await navigator.share({ title: `${theme.name} theme for Daimūn`, url }); } catch { /* cancelled */ } return; }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  }, [id, theme.name]);

  const fade = 'transition-colors duration-300 motion-reduce:transition-none';
  const segment = (on: boolean): CSSProperties => (on ? { background: look.accent, color: look.onAccent } : { color: look.fg2 });
  const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';
  const panel: CSSProperties = { background: look.surface, border: `1px solid ${look.border}` };

  return (
    <div className={`min-h-screen ${fade}`} style={{ ...surface(look), color: look.fg, outlineColor: look.accent }}>
      <div className={`sticky top-0 z-20 ${fade}`} style={{ background: look.bg, borderBottom: `1px solid ${look.border}` }}>
        <div className="max-w-5xl mx-auto px-5 py-3 flex items-center justify-between">
          <button onClick={onBack} className={`flex items-center gap-2 -ml-1 p-1 text-sm rounded ${focus}`} style={{ color: look.fg2 }}>
            <ArrowLeft className="w-5 h-5" />Back
          </button>
          <Wordmark look={look} size={20} />
          <button onClick={share} className={`flex items-center gap-1.5 p-1 text-sm rounded ${focus}`} style={{ color: look.fg2 }}>
            {copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}{copied ? 'Copied' : 'Share'}
          </button>
        </div>
      </div>

      <main className="max-w-5xl mx-auto px-5 pb-20">
        <section className="pt-10 sm:pt-14 text-center">
          <h1 className="text-[34px] sm:text-[52px] leading-[1.05] font-bold tracking-tight text-balance">Adhan times, customized your way</h1>
          <p className="mt-4 text-[17px] leading-relaxed max-w-xl mx-auto text-pretty" style={{ color: look.fg2 }}>
            Themes for the Daimūn iPhone app, with more on the way. Each one changes the prayer screen, the Home Screen widgets and the app icon. Tap one to try it on this page.
          </p>
        </section>

        {/* Picker: the real icons */}
        <div className="mt-6">
          {/* Phones: rows of four, in fixed cells so nothing moves when one grows. Wider: one line, wrapping when full */}
          <div className="grid grid-cols-4 gap-y-3 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-3 items-start py-2" role="group" aria-label="Choose a theme">
            {THEMES.map((t) => {
              const on = t.id === id;
              return (
                <button key={t.id} onClick={() => pick(t.id)} aria-pressed={on} className={`w-full ${on ? 'sm:w-[96px]' : 'sm:w-[62px]'} text-center rounded-xl transition-[width] duration-200 motion-reduce:transition-none ${focus}`}>
                  {/* Fixed height, so names stay on one line as sizes change */}
                  <span className="h-[80px] sm:h-[92px] flex items-end justify-center pb-1.5">
                  <img
                    src={icon(t.id)} alt="" width={on ? 80 : 50} height={on ? 80 : 50}
                    className={`${on ? 'w-[68px] h-[68px] sm:w-20 sm:h-20' : 'w-[50px] h-[50px]'} rounded-[23%] transition-[width,height] duration-200 motion-reduce:transition-none`}
                    style={{ boxShadow: on ? `0 0 0 2px ${look.bg}, 0 0 0 4.5px ${look.accent}` : `0 0 0 1px ${look.border}` }}
                  />
                  </span>
                  <span className={`block mt-1.5 leading-tight ${on ? 'text-[13px] sm:text-[14px]' : 'text-[12px] sm:text-[11.5px]'}`} style={{ color: on ? look.fg : look.muted, fontWeight: on ? 700 : 400 }}>{t.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 min-h-[84px] flex flex-col items-center gap-3 text-center" aria-live="polite">
          <p className="text-[16px]"><strong>{theme.name}.</strong> <span style={{ color: look.fg2 }}>{theme.blurb}</span></p>
          {theme.hasModes && (
            <div className="flex flex-wrap justify-center gap-2.5">
              {id === 'sky' && (
                <div className="inline-flex flex-wrap justify-center rounded-[22px] p-1" style={panel} role="group" aria-label="Time of day">
                  {SKY_WINDOWS.map((w) => (
                    <button key={w.id} onClick={() => setPreview(w.id === today.live ? null : w.id)} aria-pressed={sky === w.id} className={`px-2 sm:px-3 py-1.5 rounded-full text-[11.5px] sm:text-[13px] font-medium ${focus}`} style={segment(sky === w.id)}>{w.label}</button>
                  ))}
                </div>
              )}
              <div className="inline-flex rounded-full p-1" style={panel} role="group" aria-label="Light or dark">
                {[false, true].map((d) => (
                  <button key={String(d)} onClick={() => setDark(d)} aria-pressed={dark === d} className={`px-3 py-1.5 rounded-full text-[13px] font-medium ${focus}`} style={segment(dark === d)}>{d ? 'Dark' : 'Light'}</button>
                ))}
              </div>
            </div>
          )}
        </div>

        <section className="mt-8 flex flex-col md:flex-row items-center justify-center gap-10 md:gap-14" aria-label={`${theme.name} on iPhone`}>
          <figure className="flex flex-col items-center gap-4">
            <Phone look={look} label={`The Daimūn app in the ${theme.name} theme`}><AppScreen look={look} n={n} place={today.place.label} ramadanIn={ramadanIn} /></Phone>
            <figcaption className="text-[14px]" style={{ color: look.muted }}>The app</figcaption>
          </figure>
          <figure className="flex flex-col items-center gap-4">
            <Phone look={look} label={`An iPhone Home Screen with Daimūn widgets and icon in the ${theme.name} theme`}><HomeScreen look={look} theme={theme} n={n} place={today.place.label} /></Phone>
            <figcaption className="text-[14px]" style={{ color: look.muted }}>Widgets and icon</figcaption>
          </figure>
        </section>

        <div className="mt-8 flex flex-col items-center gap-2 text-center text-[14px]" style={{ color: look.muted }} aria-live="polite">
          {typing || locating === 'denied' || locating === 'failed' ? (
            <CityForm
              look={look}
              note={locating === 'denied' ? 'Location is off for this site, so type your city instead.' : locating === 'failed' ? 'We couldn’t find your location, so type your city instead.' : undefined}
              onChoose={(city) => { choose(city); setTyping(false); clearLocating(); }}
            />
          ) : today.place === TAMPA ? (
            <>
              <button onClick={locate} disabled={locating === 'busy'} className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-semibold ${focus}`} style={{ ...panel, color: look.fg }}>
                <MapPin className="w-4 h-4" style={{ color: look.accent }} />{locating === 'busy' ? 'Finding you…' : 'Show my adhan times'}
              </button>
              <p>
                Showing Tampa now. <button onClick={() => setTyping(true)} className={`underline underline-offset-2 rounded ${focus}`} style={{ color: look.fg2 }}>Type a city</button>
              </p>
            </>
          ) : (
            <p>
              Showing today’s adhan times {today.place.label === 'Near you' ? 'where you are' : `in ${today.place.label}`}. <button onClick={() => setTyping(true)} className={`underline underline-offset-2 rounded ${focus}`} style={{ color: look.fg2 }}>Change city</button>
            </p>
          )}
        </div>

        <section className="mt-14 text-center flex flex-col items-center gap-4">
          <h2 className="text-[24px] font-bold tracking-tight">{THEMES_RELEASED ? 'Get it on iPhone' : 'Coming to iPhone in the next update'}</h2>
          <p className="text-[16px] max-w-md text-pretty" style={{ color: look.fg2 }}>
            {THEMES_RELEASED
              ? 'Free, with every theme included. In the app, open the menu, then Settings, then Make it yours.'
              : 'Daimūn is free, and so is every theme. Get the app now and you’ll have them when the update arrives.'}
          </p>
          <AppStoreBadge />
        </section>

        <section className="mt-20">
          <h2 className="text-[26px] font-bold tracking-tight">All the themes</h2>
          <div className="mt-6 grid items-start grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-7">
            {THEMES.map((t) => {
              const on = t.id === id;
              return (
                <button key={t.id} onClick={() => { pick(t.id); window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }} aria-pressed={on} className={`text-left rounded-xl ${focus}`} aria-label={`Try ${t.name}. ${t.blurb}`}>
                  <div className="relative rounded-xl" style={on ? { boxShadow: `0 0 0 3px ${look.bg}, 0 0 0 6px ${look.accent}` } : undefined}>
                    <Mini look={lookFor(t.id, dark, sky)} n={n} />
                    {on && (
                      <span className="absolute -top-3 -right-2 flex items-center gap-1 rounded-full pl-2 pr-2.5 py-1 text-[12px] font-semibold" style={{ background: look.accent, color: look.onAccent }}>
                        <Check className="w-3.5 h-3.5" />Selected
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-start gap-2.5">
                    <img src={icon(t.id)} alt="" width={34} height={34} loading="lazy" className="rounded-[23%] mt-0.5" style={{ boxShadow: `0 0 0 1px ${look.border}` }} />
                    <div>
                      <div className="text-[15px] font-semibold leading-tight">{t.name}</div>
                      <div className="text-[13px] leading-snug mt-0.5" style={{ color: look.muted }}>{t.blurb}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-20 grid md:grid-cols-2 gap-5">
          <div className="rounded-3xl p-6 sm:p-7" style={panel}>
            <h2 className="text-[20px] font-bold tracking-tight">The icon follows your Home Screen</h2>
            <p className="mt-2 text-[15.5px] leading-relaxed" style={{ color: look.fg2 }}>
              Use the icon that goes with your theme or any of the others. If you set your iPhone to dark or tinted icons, it changes to match.
            </p>
            <div className="mt-6 flex gap-5">
              {([
                ['Default', <img key="d" src={icon(id)} alt="" width={72} height={72} loading="lazy" className="rounded-[23%]" />],
                ['Dark', <img key="k" src={icon(id, theme.darkIcon)} alt="" width={72} height={72} loading="lazy" className="rounded-[23%]" />],
                ['Tinted', (
                  <span key="t" className="relative block w-[72px] h-[72px] rounded-[23%] overflow-hidden isolate">
                    <img src="/themes/icon-tinted.webp" alt="" width={72} height={72} loading="lazy" />
                    <span className="absolute inset-0 mix-blend-multiply" style={{ background: look.dark ? look.accent : `color-mix(in srgb, ${look.accent} 55%, white)` }} />
                  </span>
                )],
              ] as [string, ReactNode][]).map(([label, el]) => (
                <div key={label} className="text-center">{el}<div className="mt-2 text-[12.5px]" style={{ color: look.muted }}>{label}</div></div>
              ))}
            </div>
          </div>
          <div className="rounded-3xl p-6 sm:p-7" style={panel}>
            <h2 className="text-[20px] font-bold tracking-tight">Share your look</h2>
            <div className="mt-2 flex gap-5 items-start">
              <p className="text-[15.5px] leading-relaxed" style={{ color: look.fg2 }}>
                Make a picture of today’s adhan times in your theme, sized for a story, and send it to anyone from the app.
              </p>
              <div className="w-[92px] h-[164px] flex-shrink-0 rounded-xl p-2.5 flex flex-col" style={{ ...surface(look), boxShadow: `inset 0 0 0 1px ${look.border}` }} aria-hidden="true">
                <Wordmark look={look} size={10} />
                <div className="mt-3 text-[8px] font-semibold">{n.name}</div>
                <div className="text-[15px] leading-tight whitespace-nowrap" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={n.time} /></div>
                <div className="mt-auto rounded-md px-1.5 py-1" style={{ background: look.surface, border: `1px solid ${look.border}` }}>
                  {n.day.map(([name, time]) => (
                    <div key={name} className="flex justify-between text-[5.5px] py-[2px]" style={{ color: look.fg2 }}><span>{name}</span><span>{time}</span></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-20 rounded-3xl px-6 py-12 text-center flex flex-col items-center gap-4" style={{ background: look.hero, border: `1px solid ${look.accent}40` }}>
          <img src={icon(id)} alt="" width={76} height={76} loading="lazy" className="rounded-[23%]" style={{ boxShadow: `0 0 0 1px ${look.border}` }} />
          <h2 className="text-[28px] sm:text-[34px] leading-tight font-bold tracking-tight text-balance">Adhan times wherever you live</h2>
          <p className="text-[16.5px] leading-relaxed max-w-lg text-pretty" style={{ color: look.fg2 }}>
            You don’t need a masjid listed on Daimūn to use it. The app shows the day’s adhan times and a countdown for your location, with the calculation method you follow.
          </p>
          <AppStoreBadge />
          <p className="text-[13.5px]" style={{ color: look.fg2 }}>{THEMES_RELEASED ? 'Free for iPhone.' : 'Free for iPhone. Themes arrive in the next update.'}</p>
        </section>

        <p className="mt-10 text-[13px]" style={{ color: look.muted }}>
          Pictures on this page are illustrations. They show today’s adhan times {today.place.label === 'Near you' ? 'near you' : `in ${today.place.label}`}, by the {methodFor(today.place.timeZone).name} method. You can choose another method in the app. Themes are for the iPhone app.
        </p>
      </main>
    </div>
  );
}
