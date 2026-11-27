/**
 * Ranked, typo-tolerant masjid lookup ("find this masjid"), as opposed to the
 * home page's searchMosques filter ("which masajid relate to this query").
 *
 * Accuracy over recall: exact > whole-name prefix > acronym > every word
 * matched (exact, then prefix, then typo) > substring. Typo tolerance is scaled
 * to word length, and transliteration variants are folded together
 * (Noor/Nur, Salaam/Salam, Qassam/Kassam, Al-/An-/Ar- articles), while
 * distinct names such as "Al-Rahma" and "Al Rahman" still rank exact-first.
 */

export interface MatchCandidate {
  name: string;
  address?: string;
}

export interface MatchResult<T> {
  item: T;
  index: number; // position in the input list (used as the tie-breaker)
  score: number;
  /** Normalised name words that matched, for highlighting */
  matchedWords: Set<string>;
}

// Words that say little about which masjid is meant
const GENERIC = new Set([
  'masjid', 'masjed', 'masjad', 'mosque', 'islamic', 'center', 'centre', 'society', 'community',
  'muslim', 'muslims', 'cultural', 'association', 'of', 'the', 'and', 'usa', 'inc', 'foundation',
]);
// Arabic definite article and its sun-letter forms
const ARTICLES = new Set(['al', 'el', 'ul', 'an', 'ar', 'as', 'ash', 'at', 'ad', 'az', 'adh', 'ath']);

/** Lowercase, strip accents and punctuation, split into words */
export function words(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`ʿʾ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Folds common transliteration variants so they compare equal */
export function phonetic(w: string): string {
  return w
    .replace(/q/g, 'k')
    .replace(/oo|ou|uu/g, 'u')
    .replace(/ee|ii/g, 'i')
    .replace(/aa/g, 'a')
    .replace(/(.)\1+/g, '$1');
}

/** "alnoor" → "noor"; leaves short words and non-article starts alone */
function stripGluedArticle(w: string): string | null {
  const m = w.match(/^(al|el|an|ar|as|ash|at|ad|az)(.{3,})$/);
  return m ? m[2] : null;
}

/** Optimal-string-alignment distance (Levenshtein + adjacent transposition) */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length;
  const n = b.length;
  let prev2: number[] = [];
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

/** Typos allowed for a query word of this length */
function allowedTypos(len: number): number {
  if (len <= 3) return 0;
  if (len <= 5) return 1;
  if (len <= 8) return 2;
  return 3;
}

interface WordInfo {
  raw: string; // normalised word, for highlighting
  keys: string[]; // phonetic forms to compare against
  generic: boolean;
}

function wordInfo(w: string): WordInfo {
  const keys = [phonetic(w)];
  const stripped = stripGluedArticle(w);
  if (stripped) keys.push(phonetic(stripped));
  return { raw: w, keys, generic: GENERIC.has(w) };
}

function contentWords(ws: string[]): string[] {
  return ws.filter((w) => !ARTICLES.has(w));
}

/** How well one query word matches one target word: 0 (no) … 1 (exact) */
function isSubsequence(a: string, b: string): boolean {
  let i = 0;
  for (const ch of b) if (ch === a[i]) i++;
  return i === a.length;
}

function wordScore(q: string, target: WordInfo, isLastQueryWord: boolean): number {
  // Literal match beats a transliteration-folded one ("nur" → Al-Nur before An-Noor)
  if (q === target.raw) return 1;
  // A single typed letter: start of any word, while that word is being typed
  if (q.length === 1) return isLastQueryWord && target.raw.startsWith(q) ? 0.6 : 0;
  const stripped = stripGluedArticle(q);
  const qKeys = stripped ? [phonetic(q), phonetic(stripped)] : [phonetic(q)];
  let best = 0;
  for (const qk of qKeys) best = Math.max(best, keyScore(qk, target, isLastQueryWord));
  return best;
}

function keyScore(qk: string, target: WordInfo, isLastQueryWord: boolean): number {
  let best = 0;
  for (const tk of target.keys) {
    if (tk === qk) return 0.95;
    // Short word missing one letter ("omr" → omar): same first letter, in order
    if (qk.length === 3 && tk.length === 4 && qk[0] === tk[0] && isSubsequence(qk, tk)) best = Math.max(best, 0.6);
    // Prefix: the user is still typing (or abbreviating) this word
    if (qk.length >= 2 && tk.startsWith(qk)) best = Math.max(best, isLastQueryWord ? 0.9 : 0.8);
    const max = allowedTypos(qk.length);
    if (max > 0) {
      const d = editDistance(qk, tk, max);
      if (d <= max) best = Math.max(best, 0.75 - 0.1 * d);
      // Typo inside a word that is still being typed: compare to the same-length prefix
      if (isLastQueryWord && tk.length > qk.length) {
        const dp = editDistance(qk, tk.slice(0, qk.length), max);
        if (dp <= max) best = Math.max(best, 0.65 - 0.1 * dp);
      }
    }
  }
  return best;
}

export function rankMasjidMatches<T extends MatchCandidate>(query: string, items: T[], limit = 6): MatchResult<T>[] {
  const qWords = words(query);
  if (qWords.length === 0) return [];
  const qJoined = qWords.join(' ');
  const qCompact = qWords.join('');
  let qContent = contentWords(qWords);
  if (qContent.length === 0) qContent = qWords;
  const qAllGeneric = qContent.every((w) => GENERIC.has(w));

  const results: MatchResult<T>[] = [];

  items.forEach((item, index) => {
    const nWords = words(item.name);
    const nJoined = nWords.join(' ');
    const nameInfos = contentWords(nWords).map(wordInfo);
    const addrInfos = words(item.address ?? '').map(wordInfo);
    const matchedWords = new Set<string>();
    let score = 0;

    // 1. Whole-name exact / prefix
    if (nJoined === qJoined) {
      score = 1000;
      nWords.forEach((w) => matchedWords.add(w));
    } else if (nJoined.startsWith(qJoined) && qJoined.length >= 1) {
      score = 900 + 50 * (qJoined.length / nJoined.length);
    }

    // 2. Acronym: "icb" → Islamic Center of Brandon, "hmcc" → Heathrow Muslim Community Center
    if (score < 800 && qWords.length === 1 && qCompact.length >= 2) {
      const initials = nWords.map((w) => w[0]).join('');
      const initialsNoStop = nWords.filter((w) => w !== 'of' && w !== 'the' && !ARTICLES.has(w)).map((w) => w[0]).join('');
      if (initials.startsWith(qCompact) || initialsNoStop.startsWith(qCompact)) {
        score = Math.max(score, initials === qCompact || initialsNoStop === qCompact ? 850 : 800);
      }
    }

    // 3. Word by word: every distinctive query word must find a home
    let weighted = 0;
    let totalWeight = 0;
    let missedDistinctive = false;
    qContent.forEach((q, qi) => {
      const isLast = qi === qContent.length - 1;
      const generic = GENERIC.has(q) && !qAllGeneric;
      const weight = generic ? 0.35 : 1;
      let best = 0;
      let bestWord: string | null = null;
      for (const nw of nameInfos) {
        const s = wordScore(q, nw, isLast);
        if (s > best) { best = s; bestWord = nw.raw; }
      }
      // Address (city, street) counts, but less than the name
      for (const aw of addrInfos) {
        const s = wordScore(q, aw, isLast) * 0.6;
        if (s > best) { best = s; bestWord = null; }
      }
      if (bestWord && best > 0) matchedWords.add(bestWord);
      if (best === 0 && !generic) missedDistinctive = true;
      weighted += best * weight;
      totalWeight += weight;
    });
    if (!missedDistinctive && totalWeight > 0 && weighted > 0) {
      // Prefer names with fewer distinctive words left unmatched
      const distinctiveInName = nameInfos.filter((w) => !w.generic).length || 1;
      const matchedDistinctive = [...matchedWords].filter((w) => !GENERIC.has(w)).length;
      const coverage = Math.min(1, matchedDistinctive / distinctiveInName);
      const wordLevel = 700 * (weighted / totalWeight) + 40 * coverage;
      score = Math.max(score, wordLevel);
    }

    // 4. Plain substring anywhere in the name (e.g. "slig" inside "sligh")
    if (score < 450 && qCompact.length >= 3 && nWords.join('').includes(qCompact)) score = 450;

    if (score >= 300) results.push({ item, index, score, matchedWords });
  });

  results.sort((a, b) => b.score - a.score || a.index - b.index);
  return results.slice(0, limit);
}
