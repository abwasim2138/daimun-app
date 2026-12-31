/**
 * The iPhone app's themes, for the /themes page. Colours are copied from the
 * iOS app (Daimun/UI/Theme/AppTheme.swift and BrandColors.swift); if a theme
 * changes there, change it here too.
 */

/** Flip to true once the App Store version with themes is live. */
export const THEMES_RELEASED = false;

export type ThemeId =
  | 'classic' | 'sky' | 'midnight' | 'green' | 'ink' | 'chalk'
  | 'cozy' | 'blueprint' | 'pixel' | 'aero' | 'pastel';

export type SkyWindow = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface Look {
  dark: boolean;
  bg: string;
  surface: string;
  fg: string;
  fg2: string;
  muted: string;
  border: string;
  accent: string;
  onAccent: string;
  /** Smaller cards (Ramadan, events). Same as the accent in most themes. */
  card: string;
  /** Background of the main prayer card. */
  hero: string;
  /** Wordmark fill: a gradient that follows the prayer, or the accent. */
  wordmark: string;
  pattern?: 'grid' | 'dots';
  /** Big numbers in the dot-matrix face. */
  dotNumbers?: boolean;
}

export interface AppTheme {
  id: ThemeId;
  name: string;
  blurb: string;
  /** Classic and Sky come in light and dark; the rest are one look. */
  hasModes?: boolean;
  /** Has separate artwork for the Dark Home Screen style. */
  darkIcon?: boolean;
}

export const THEMES: AppTheme[] = [
  { id: 'classic', name: 'Classic', blurb: 'Sand by day, black by night, with gold.', hasModes: true },
  { id: 'sky', name: 'Sky', blurb: 'Changes color with each prayer, Fajr to Isha.', hasModes: true },
  { id: 'midnight', name: 'Midnight', blurb: 'Deep navy and gold.' },
  { id: 'green', name: 'Masjid Green', blurb: 'Dark green and gold.' },
  { id: 'ink', name: 'Ink', blurb: 'Black on paper.', darkIcon: true },
  { id: 'chalk', name: 'Chalk', blurb: 'White on true black.' },
  { id: 'cozy', name: 'Cozy', blurb: 'Terracotta, sage and cream.', darkIcon: true },
  { id: 'blueprint', name: 'Blueprint', blurb: 'White lines on drafting blue.' },
  { id: 'pixel', name: 'Pixel', blurb: 'Dot-matrix numbers in warm amber.' },
  { id: 'aero', name: 'Aero', blurb: 'Pale aqua, bright and clean.', darkIcon: true },
  { id: 'pastel', name: 'Pastel', blurb: 'Soft lilac and berry.', darkIcon: true },
];

export const SKY_WINDOWS: { id: SkyWindow; label: string }[] = [
  { id: 'fajr', label: 'Fajr' },
  { id: 'sunrise', label: 'Sunrise' },
  { id: 'dhuhr', label: 'Dhuhr' },
  { id: 'asr', label: 'Asr' },
  { id: 'maghrib', label: 'Maghrib' },
  { id: 'isha', label: 'Isha' },
];

/** [background, accent] for light and dark, per prayer window. */
const SKY: Record<SkyWindow, { light: [string, string]; dark: [string, string] }> = {
  fajr: { light: ['#EEEAF6', '#6D28D9'], dark: ['#0E0B1A', '#C4B5FD'] },
  sunrise: { light: ['#F6EEDC', '#8A5A00'], dark: ['#120E06', '#FBBF24'] },
  dhuhr: { light: ['#F3EFE3', '#7A5A00'], dark: ['#11100A', '#F2C75C'] },
  asr: { light: ['#F4EADB', '#9A4A05'], dark: ['#120C06', '#FB923C'] },
  maghrib: { light: ['#F6E6E4', '#B4233F'], dark: ['#140A0C', '#FB7185'] },
  isha: { light: ['#E7E9F5', '#4338CA'], dark: ['#0A0C16', '#A5B4FC'] },
};

/** The wordmark's three-stop gradient, per prayer window. */
const WORDMARK: Record<SkyWindow, { light: string; dark: string }> = {
  fajr: { light: '#2563EB,#A855F7,#F43F5E', dark: '#60A5FA,#D8B4FE,#FDA4AF' },
  sunrise: { light: '#D97706,#CA8A04,#F97316', dark: '#FBBF24,#FACC15,#FDBA74' },
  dhuhr: { light: '#B45309,#A16207,#EA580C', dark: '#F59E0B,#EAB308,#FB923C' },
  asr: { light: '#B45309,#EA580C,#A16207', dark: '#FBBF24,#FB923C,#FACC15' },
  maghrib: { light: '#EA580C,#E11D48,#9333EA', dark: '#FB923C,#FB7185,#C084FC' },
  isha: { light: '#6366F1,#3B82F6,#8B5CF6', dark: '#A5B4FC,#93C5FD,#C4B5FD' },
};

const DARK = {
  dark: true, surface: '#111111', fg: '#FFFFFF', fg2: 'rgba(255,255,255,.70)', muted: 'rgba(255,255,255,.56)',
  border: 'rgba(255,255,255,.10)', onAccent: '#0A0A0A',
};
const LIGHT = {
  dark: false, surface: '#FFFFFF', fg: '#111827', fg2: '#374151', muted: '#4F545F',
  border: '#E5E7EB', onAccent: '#FFFFFF',
};

/** The app's accent wash: 18% fading to 6% in dark looks, 10% to 3% in light. */
function wash(accent: string, dark: boolean, surface: string): string {
  const [a, b] = dark ? ['2E', '0F'] : ['1A', '08'];
  return `linear-gradient(135deg, ${accent}${a}, ${accent}${b}), ${surface}`;
}

type Fixed = Partial<Look> & { bg: string; accent: string };

const FIXED: Record<Exclude<ThemeId, 'classic' | 'sky'>, Fixed> = {
  midnight: { ...DARK, bg: '#0B1020', surface: '#121A2E', accent: '#E2BE57' },
  green: { ...DARK, bg: '#06140F', surface: '#0C1F18', accent: '#D9B649' },
  ink: { ...LIGHT, bg: '#FAFAF7', border: '#E4E4DE', fg2: '#2B2B2B', muted: '#474747', accent: '#1A1A1A' },
  chalk: { ...DARK, bg: '#000000', surface: '#0E0E0E', accent: '#F5F5F5' },
  cozy: {
    ...LIGHT, bg: '#FBEFDD', surface: '#FFFAF2', border: '#EBDCC3', fg: '#2E1D15', fg2: '#4A352A', muted: '#65503F',
    accent: '#9A4028', card: '#4E5F34',
  },
  blueprint: {
    ...DARK, bg: '#0B2A5B', surface: '#103366', border: 'rgba(255,255,255,.24)', fg2: 'rgba(255,255,255,.82)',
    muted: 'rgba(255,255,255,.72)', accent: '#BFE3FF', pattern: 'grid',
  },
  pixel: { ...DARK, bg: '#0C0805', surface: '#15100B', accent: '#FF9E45', pattern: 'dots', dotNumbers: true },
  aero: { ...LIGHT, bg: '#E3F4FA', border: '#C9E6F0', fg2: '#1F3B4D', muted: '#3D5566', accent: '#0A6A93' },
  pastel: { ...LIGHT, bg: '#F5EDF7', border: '#E8DAEC', fg2: '#463A52', muted: '#5A4E66', accent: '#8E3A84' },
};

export function lookFor(id: ThemeId, dark: boolean, window: SkyWindow): Look {
  if (id === 'classic') {
    const accent = dark ? '#D4AF37' : '#835F08';
    return {
      ...(dark ? DARK : LIGHT),
      bg: dark ? '#0A0A0A' : '#EDE5D8',
      accent,
      card: dark ? '#F59E0B' : '#9A5404',
      hero: dark
        ? 'linear-gradient(135deg, #3B2A0F, #202616, #07342F)'
        : 'linear-gradient(135deg, #FFF0D1, #DFF7EF, #EDEEFF)',
      wordmark: `linear-gradient(90deg, ${WORDMARK[window][dark ? 'dark' : 'light']})`,
    };
  }
  if (id === 'sky') {
    const base = dark ? DARK : LIGHT;
    const [bg, accent] = SKY[window][dark ? 'dark' : 'light'];
    return {
      ...base, bg, accent, card: accent, hero: wash(accent, dark, base.surface),
      wordmark: `linear-gradient(90deg, ${WORDMARK[window][dark ? 'dark' : 'light']})`,
    };
  }
  const t = FIXED[id] as Look;
  return {
    ...t,
    card: t.card ?? t.accent,
    hero: wash(t.accent, t.dark, t.surface),
    wordmark: `linear-gradient(90deg, ${t.accent}, ${t.accent})`,
  };
}
