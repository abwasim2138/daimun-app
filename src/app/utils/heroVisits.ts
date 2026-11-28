/**
 * The home-page hero is an introduction: show it on someone's first two page
 * loads (refreshes count), then get out of the way. Decided once per page load,
 * so moving around inside the site doesn't use one up. Stored on this device only.
 */

const SEEN_KEY = 'daimun-hero-visits';
const SHOW_FOR_LOADS = 2;

let decided: boolean | undefined; // once per page load

/** Call when the home page mounts. The first call in a page load counts the view. */
export function shouldShowHero(): boolean {
  if (decided !== undefined) return decided;
  try {
    const seen = Number(localStorage.getItem(SEEN_KEY)) || 0;
    decided = seen < SHOW_FOR_LOADS;
    if (decided) localStorage.setItem(SEEN_KEY, String(seen + 1));
  } catch {
    decided = true; // storage blocked (private mode): just show it
  }
  return decided;
}
