/**
 * The home-page hero is an introduction: show it on someone's first two visits,
 * then get out of the way. A "visit" is a browser session, so reloads and
 * moving around the site don't use one up. Stored on this device only.
 */

const SEEN_KEY = 'daimun-hero-visits';
const SESSION_KEY = 'daimun-hero-show';
const SHOW_FOR_VISITS = 2;

/** Call once when the home page mounts. Decides for the whole session and counts the visit. */
export function shouldShowHero(): boolean {
  try {
    const decided = sessionStorage.getItem(SESSION_KEY);
    if (decided !== null) return decided === '1';
    const seen = Number(localStorage.getItem(SEEN_KEY)) || 0;
    const show = seen < SHOW_FOR_VISITS;
    sessionStorage.setItem(SESSION_KEY, show ? '1' : '0');
    if (show) localStorage.setItem(SEEN_KEY, String(seen + 1));
    return show;
  } catch {
    return true; // storage blocked (private mode): just show it
  }
}
