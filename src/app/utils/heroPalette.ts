/**
 * Hero colours for the current prayer window, so the hero cards follow the same
 * time-of-day theme as the wordmark and the Upcoming Salah card: dawn blue and
 * rose at Fajr, gold through the day, sunset rose at Maghrib, night indigo at Isha.
 */

export type PrayerWindowName = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface HeroPalette {
  /** card background, light and dark mode */
  lightBg: string;
  darkBg: string;
  /** two soft glow colours as "r,g,b" (combined with an alpha where used) */
  glowA: string;
  glowB: string;
  /** solid accent for small details (status dot, reminder text) */
  accent: string;
  /** stars only make sense when it's dark outside */
  night: boolean;
}

const P: Record<PrayerWindowName, HeroPalette> = {
  fajr: {
    lightBg: 'linear-gradient(135deg, #f8f7fc, #efeaf3, #e7dee0)',
    darkBg: 'linear-gradient(135deg, #121a33, #1a1736, #0b0f1a)',
    glowA: '96,165,250', glowB: '251,113,133', accent: '#6d8df5', night: true,
  },
  sunrise: {
    lightBg: 'linear-gradient(135deg, #fefcf5, #f9f0dc, #f0e3c8)',
    darkBg: 'linear-gradient(135deg, #1d1810, #19150c, #0d0b07)',
    glowA: '245,158,11', glowB: '250,204,21', accent: '#d97706', night: false,
  },
  dhuhr: {
    lightBg: 'linear-gradient(135deg, #fffdf4, #fbf2da, #f2e4c4)',
    darkBg: 'linear-gradient(135deg, #1c180b, #18140a, #0c0a06)',
    glowA: '234,179,8', glowB: '249,115,22', accent: '#ca8a04', night: false,
  },
  asr: {
    lightBg: 'linear-gradient(135deg, #fdf9f2, #f7ebd9, #eedcc4)',
    darkBg: 'linear-gradient(135deg, #1e150c, #1a120a, #0d0906)',
    glowA: '249,115,22', glowB: '217,119,6', accent: '#ea580c', night: false,
  },
  maghrib: {
    lightBg: 'linear-gradient(135deg, #fdf7f6, #f6e6e8, #ecd7de)',
    darkBg: 'linear-gradient(135deg, #22121d, #1b1125, #0c0a12)',
    glowA: '244,63,94', glowB: '168,85,247', accent: '#e11d48', night: true,
  },
  isha: {
    lightBg: 'linear-gradient(135deg, #f7f8fc, #eaecf6, #dfe1ef)',
    darkBg: 'linear-gradient(135deg, #12182a, #151c33, #0b0f1a)',
    glowA: '99,102,241', glowB: '139,92,246', accent: '#6366f1', night: true,
  },
};

export function heroPalette(window: string | undefined): HeroPalette {
  return P[(window as PrayerWindowName) ?? 'isha'] ?? P.isha;
}
