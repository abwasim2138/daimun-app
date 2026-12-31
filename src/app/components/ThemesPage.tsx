import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, Check, MapPin, Moon, Share2, Sun, Sunrise, Sunset } from 'lucide-react';
import { SITE_URL } from '../utils/api';
import { AppStoreBadge } from './AppStoreBadge';
import {
  SKY_WINDOWS, THEMES, THEMES_RELEASED, lookFor, type AppTheme, type Look, type SkyWindow, type ThemeId,
} from '../content/themes';

const DOTO = "'Doto', 'Exo 2', sans-serif";
const icon = (id: ThemeId, dark = false) => `/themes/icon-${id}${dark ? '-dark' : ''}.webp`;

/** What the phones show in each window: the next prayer, then what follows. */
const NEXT: Record<SkyWindow, { name: string; time: string; left: string; done: number; Icon: typeof Sun }> = {
  fajr: { name: 'Sunrise', time: '7:20 AM', left: '41m', done: 0.41, Icon: Sunrise },
  sunrise: { name: 'Dhuhr', time: '12:33 PM', left: '3h 5m', done: 0.4, Icon: Sun },
  dhuhr: { name: 'Asr', time: '3:25 PM', left: '1h 12m', done: 0.58, Icon: Sun },
  asr: { name: 'Maghrib', time: '5:44 PM', left: '52m', done: 0.62, Icon: Sunset },
  maghrib: { name: 'Isha', time: '6:53 PM', left: '24m', done: 0.65, Icon: Moon },
  isha: { name: 'Fajr', time: '6:11 AM', left: '7h 49m', done: 0.31, Icon: Moon },
};
const DAY = [['Fajr', '6:11 AM'], ['Dhuhr', '12:33 PM'], ['Asr', '3:25 PM'], ['Maghrib', '5:44 PM'], ['Isha', '6:53 PM']];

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

function AppScreen({ look, window }: { look: Look; window: SkyWindow }) {
  const n = NEXT[window];
  return (
    <div className="absolute inset-0 px-4 pt-[46px]" style={{ ...surface(look), color: look.fg }}>
      <Wordmark look={look} size={23} />
      <div
        className="mt-3 rounded-2xl px-3.5 py-3 flex items-center justify-between"
        style={{ background: `${look.card}${look.dark ? '1F' : '17'}`, border: `1px solid ${look.card}40` }}
      >
        <div>
          <div className="text-[9px] font-semibold tracking-[.12em]" style={{ color: look.card }}>RAMAḌĀN 1448</div>
          <div className="text-[13px] font-semibold mt-1">Ramaḍān approaches</div>
          <div className="text-[10px] mt-1" style={{ color: look.muted }}>Expected Mon, Feb 8.</div>
        </div>
        <Ring look={look} size={46} done={0.33} color={look.card}><span className="text-[14px] font-bold">40</span></Ring>
      </div>
      <div className="mt-2.5 rounded-[22px] px-4 py-4" style={{ background: look.hero, border: `1px solid ${look.accent}40` }}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[9px] font-semibold tracking-[.12em]" style={{ color: look.muted }}>NEXT UP</div>
            <div className="text-[13px] font-semibold mt-2">{n.name}</div>
            <div className="text-[27px] leading-none mt-1.5 whitespace-nowrap" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={n.time} /></div>
          </div>
          <Ring look={look} size={62} done={n.done} color={look.accent}><span className="text-[10px] font-semibold">{n.left}</span></Ring>
        </div>
        <div className="mt-3 pt-2.5 text-[11px]" style={{ borderTop: `1px solid ${look.border}`, color: look.fg2 }}>Your masjid</div>
      </div>
      <div className="mt-2.5 rounded-[20px] px-3.5 py-1" style={{ background: look.surface, border: `1px solid ${look.border}` }}>
        {DAY.map(([name, time], i) => {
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

function HomeScreen({ look, theme, window }: { look: Look; theme: AppTheme; window: SkyWindow }) {
  const n = NEXT[window];
  const at = DAY.findIndex(([name]) => name === n.name);
  const after = [1, 2].map((k) => DAY[(at + k + DAY.length) % DAY.length]);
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
            <MapPin className="w-2.5 h-2.5" style={{ color: look.accent }} />Tampa
          </div>
          <div className="flex items-center gap-1 mt-1.5 text-[12px] font-semibold">
            <n.Icon className="w-3 h-3" style={{ color: look.accent }} />{n.name}
          </div>
          <div className="text-[19px] leading-tight whitespace-nowrap" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={n.time} /></div>
          <div className="mt-auto space-y-1">
            {after.map(([name, time]) => (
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
          <div className="text-[9.5px] mt-0.5" style={{ color: look.fg2 }}>Your masjid</div>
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
function Mini({ look, window }: { look: Look; window: SkyWindow }) {
  const n = NEXT[window];
  return (
    <div className="rounded-xl p-3" style={{ ...surface(look), boxShadow: `inset 0 0 0 1px ${look.border}` }} aria-hidden="true">
      <Wordmark look={look} size={15} />
      <div className="mt-2 rounded-lg px-2.5 py-2 flex items-center justify-between gap-1" style={{ background: look.hero, border: `1px solid ${look.accent}33` }}>
        <div>
          <div className="text-[10px] font-semibold" style={{ color: look.fg2 }}>{n.name}</div>
          <div className="text-[18px] leading-tight" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={n.time.split(' ')[0]} /></div>
        </div>
        <Ring look={look} size={26} done={0.66} color={look.accent}>{null}</Ring>
      </div>
    </div>
  );
}

function initialTheme(): ThemeId {
  const q = new URLSearchParams(window.location.search).get('theme');
  return THEMES.find((t) => t.id === q)?.id ?? 'sky';
}

export function ThemesPage({ onBack }: { onBack: () => void }) {
  const [id, setId] = useState<ThemeId>(initialTheme);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [sky, setSky] = useState<SkyWindow>('maghrib');
  const [copied, setCopied] = useState(false);
  const theme = THEMES.find((t) => t.id === id)!;
  const look = useMemo(() => lookFor(id, dark, sky), [id, dark, sky]);

  useEffect(() => { document.title = 'Themes, widgets and app icons | Daimun'; window.scrollTo(0, 0); }, []);

  // Keep the chosen theme in the middle of the picker when it scrolls sideways
  const picker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = picker.current;
    const on = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !on) return;
    const a = row.getBoundingClientRect();
    const b = on.getBoundingClientRect();
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollBy({ left: b.left + b.width / 2 - (a.left + a.width / 2), behavior: calm ? 'auto' : 'smooth' });
  }, [id]);

  const pick = useCallback((next: ThemeId) => {
    setId(next);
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
        <div ref={picker} className="mt-6 -mx-5 px-5 overflow-x-auto [scrollbar-width:none]">
          <div className="flex items-start gap-3 w-max mx-auto py-2" role="group" aria-label="Choose a theme">
            {THEMES.map((t) => {
              const on = t.id === id;
              return (
                <button key={t.id} onClick={() => pick(t.id)} aria-pressed={on} className={`${on ? 'w-[96px]' : 'w-[62px]'} text-center rounded-xl transition-[width] duration-200 motion-reduce:transition-none ${focus}`}>
                  {/* Fixed height, so names stay on one line as sizes change */}
                  <span className="h-[92px] flex items-end justify-center pb-1.5">
                  <img
                    src={icon(t.id)} alt="" width={on ? 80 : 50} height={on ? 80 : 50}
                    className={`${on ? 'w-20 h-20' : 'w-[50px] h-[50px]'} rounded-[23%] transition-[width,height] duration-200 motion-reduce:transition-none`}
                    style={{ boxShadow: on ? `0 0 0 2px ${look.bg}, 0 0 0 4.5px ${look.accent}` : `0 0 0 1px ${look.border}` }}
                  />
                  </span>
                  <span className={`block mt-1.5 leading-tight ${on ? 'text-[14px]' : 'text-[11.5px]'}`} style={{ color: on ? look.fg : look.muted, fontWeight: on ? 700 : 400 }}>{t.name}</span>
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
                <div className="inline-flex rounded-full p-1" style={panel} role="group" aria-label="Time of day">
                  {SKY_WINDOWS.map((w) => (
                    <button key={w.id} onClick={() => setSky(w.id)} aria-pressed={sky === w.id} className={`px-2 sm:px-3 py-1.5 rounded-full text-[11.5px] sm:text-[13px] font-medium ${focus}`} style={segment(sky === w.id)}>{w.label}</button>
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
            <Phone look={look} label={`The Daimūn app in the ${theme.name} theme`}><AppScreen look={look} window={sky} /></Phone>
            <figcaption className="text-[14px]" style={{ color: look.muted }}>The app</figcaption>
          </figure>
          <figure className="flex flex-col items-center gap-4">
            <Phone look={look} label={`An iPhone Home Screen with Daimūn widgets and icon in the ${theme.name} theme`}><HomeScreen look={look} theme={theme} window={sky} /></Phone>
            <figcaption className="text-[14px]" style={{ color: look.muted }}>Widgets and icon</figcaption>
          </figure>
        </section>

        <section className="mt-16 text-center flex flex-col items-center gap-4">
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
              const w: SkyWindow = t.id === 'sky' ? sky : 'dhuhr';
              const on = t.id === id;
              return (
                <button key={t.id} onClick={() => { pick(t.id); window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }} aria-pressed={on} className={`text-left rounded-xl ${focus}`} aria-label={`Try ${t.name}. ${t.blurb}`}>
                  <div className="relative rounded-xl" style={on ? { boxShadow: `0 0 0 3px ${look.bg}, 0 0 0 6px ${look.accent}` } : undefined}>
                    <Mini look={lookFor(t.id, dark, w)} window={w} />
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
                <div className="mt-3 text-[8px] font-semibold">{NEXT[sky].name}</div>
                <div className="text-[15px] leading-tight whitespace-nowrap" style={{ ...bigTime(look), color: look.accent }}><Time look={look} text={NEXT[sky].time} /></div>
                <div className="mt-auto rounded-md px-1.5 py-1" style={{ background: look.surface, border: `1px solid ${look.border}` }}>
                  {DAY.map(([name, time]) => (
                    <div key={name} className="flex justify-between text-[5.5px] py-[2px]" style={{ color: look.fg2 }}><span>{name}</span><span>{time}</span></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <p className="mt-10 text-[13px]" style={{ color: look.muted }}>
          Pictures on this page are illustrations with sample times. Themes are for the iPhone app.
        </p>
      </main>
    </div>
  );
}
