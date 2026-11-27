/**
 * Blog posts: practical, local (Tampa Bay & Orlando) guides.
 *
 * Plain data with no React or browser APIs, so the same file feeds the blog
 * pages in the app and the Netlify edge function that gives search engines the
 * title, description, structured data and full text (netlify/edge-functions/seo.ts).
 *
 * Inline links use [text](url); internal links start with "/".
 * Keep posts factual: name a specific place only when a source confirms it, and
 * list that source under `sources`.
 */

export type Block =
  | { p: string }
  | { list: string[] }
  | { note: string } // a highlighted aside
  | { avoid: string[] }; // a "skip these" list

export interface BlogSection {
  heading: string;
  blocks: Block[];
}

export interface BlogPost {
  slug: string;
  title: string;
  /** <title> for search results, ≤ ~60 characters */
  seoTitle: string;
  /** meta description, ≤ ~155 characters */
  description: string;
  published: string; // YYYY-MM-DD
  updated?: string; // YYYY-MM-DD
  readMinutes: number;
  intro: string[];
  sections: BlogSection[];
  sources: { label: string; url: string }[];
}

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: 'where-to-pray-without-a-masjid',
    title: 'Where to Pray When There’s No Masjid Nearby in Tampa Bay & Orlando',
    seoTitle: 'Where to Pray Without a Masjid — Tampa & Orlando',
    description:
      'Rest areas, parks, airport and hospital chapels, libraries and more: practical places to pray salah around Tampa Bay and Orlando when no masjid is close.',
    published: '2026-11-27',
    readMinutes: 4,
    intro: [
      'The Prophet ﷺ said the whole earth has been made a place of prayer for him ([Sahih al-Bukhari 335](https://sunnah.com/bukhari:335)). Any clean spot will do. Finding a good one when you’re out running errands, driving I-4 or spending a day at the parks is the hard part.',
      'These are the most practical options around Tampa Bay and Orlando, along with a few places to avoid.',
    ],
    sections: [
      {
        heading: 'Before you start',
        blocks: [
          {
            list: [
              'Qibla from Tampa Bay and Orlando is northeast, about 55° from north. The [Qibla finder](/qibla) shows it on your phone.',
              'Keep a travel prayer mat or a clean jacket in the car. It turns almost any spot into a clean one.',
              'Pick a spot where nobody has to step around you or walk in front of you.',
            ],
          },
        ],
      },
      {
        heading: 'Rest areas and Turnpike service plazas',
        blocks: [
          { p: 'Restrooms give you a place to make wudu. Most rest areas also have a grassy area or picnic tables a short walk from the building where you can pray. Wipe the sink area dry when you’re done.' },
          { p: 'On Florida’s Turnpike, Turkey Lake (Orange County) and Canoe Creek (Osceola County) are the full-service plazas closest to Orlando. The Florida Department of Transportation keeps a [map of every rest area and service plaza](https://fdot.gov/maintenance/rest-area-app).' },
        ],
      },
      {
        heading: 'Parks with picnic areas',
        blocks: [
          { p: 'City and county parks are some of the easiest places to pray: open grass, shaded picnic pavilions, and often restrooms. A pavilion that isn’t booked is quiet, covered and usually clean.' },
        ],
      },
      {
        heading: 'The side or back of a shopping plaza',
        blocks: [
          { p: 'The storefront side of a plaza is busy with shoppers and cars. The side or back of the building usually has a quiet strip of sidewalk or grass. Stay out of drive lanes, loading zones and doorways.' },
        ],
      },
      {
        heading: 'The top floor of a parking garage',
        blocks: [
          { p: 'Outside peak hours, the top level of a garage is often nearly empty. Choose a corner well away from the driving lane, and use a mat because the concrete is rarely clean.' },
        ],
      },
      {
        heading: 'Library study rooms',
        blocks: [
          { p: 'Many public library branches have small study rooms. They’re quiet, clean and have a door, and some can be reserved ahead online. A library is also a good place to wait for the next prayer time.' },
        ],
      },
      {
        heading: 'Chapels at airports and hospitals',
        blocks: [
          { p: 'Airports and hospitals usually have an interfaith chapel or reflection room that anyone may use.' },
          {
            list: [
              'Orlando International Airport (MCO): an interfaith chapel just past the security checkpoint for Gates 1–59, and a reflection room by the entrance to Gates 70–99. Both are open to anyone with a boarding pass.',
              'Tampa International Airport (TPA): a chapel in the Main Terminal, right next to the Airside F shuttle.',
              'Tampa General Hospital: a chapel open to all faiths on the first floor, near the West Pavilion visitor elevators. It even holds Friday (Jumu’ah) prayers there at 1:30 PM.',
              'Most other hospitals have a chapel for patients, families and visitors too. The front desk can point you to it.',
            ],
          },
        ],
      },
      {
        heading: 'Theme parks: ask Guest Services',
        blocks: [
          { p: 'Orlando’s big theme parks don’t have dedicated prayer rooms. Guest Services (sometimes called Guest Relations) near each park’s entrance can suggest a quiet spot nearby.' },
          { note: 'Some parks have sensory-friendly quiet rooms for guests who need a low-stimulation break. They aren’t prayer rooms, so ask Guest Services before using one.' },
        ],
      },
      {
        heading: 'Muslim-owned businesses',
        blocks: [
          { p: 'Halal restaurants, grocery stores and other Muslim-owned shops often have a small prayer corner in the back. Just ask. Most owners are happy to help.' },
        ],
      },
      {
        heading: 'Places to avoid',
        blocks: [
          {
            avoid: [
              'Hallways, stairwells and doorways. Exits have to stay clear for fire safety, and people shouldn’t have to step around you.',
              'Store fitting rooms. They’re for customers who are waiting, and staff may not be comfortable with it.',
              'Inside a restroom.',
              'Driving lanes in a parking lot or garage.',
            ],
          },
        ],
      },
      {
        heading: 'If there are masjids near you',
        blocks: [
          { p: 'Praying at a masjid, in jama’ah, is always the better choice when one is within reach, and in Tampa Bay or Orlando one may be closer than you think. [Daimun](/) lists masjids across both areas, sorted by distance from you, with today’s iqama times, so you can see whether you’ll make the jama’ah. [Today’s times for every masjid](/prayer-times) are also on one page.' },
        ],
      },
    ],
    sources: [
      { label: 'Sahih al-Bukhari 335 (sunnah.com)', url: 'https://sunnah.com/bukhari:335' },
      { label: 'Orlando International Airport: While You’re Waiting', url: 'https://www.flymco.com/frequently-asked-questions/while-youre-waiting/' },
      { label: 'FDOT: Florida’s Turnpike service plazas', url: 'https://fdot.gov/maintenance/rest-area-app/service-plazas-turnpike' },
      { label: 'Tampa General Hospital: Spiritual Health and Education', url: 'https://www.tgh.org/patients-visitors/department-of-spiritual-health-and-education' },
    ],
  },
];

export const postBySlug = (slug: string) => BLOG_POSTS.find((p) => p.slug === slug);

/** Newest first */
export const postsNewestFirst = () => [...BLOG_POSTS].sort((a, b) => b.published.localeCompare(a.published));

/** Split "see the [Qibla finder](/qibla) here" into text and link pieces. */
export function inlineParts(s: string): ({ text: string } | { text: string; href: string })[] {
  const out: ({ text: string } | { text: string; href: string })[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of s.matchAll(re)) {
    if (m.index! > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[1], href: m[2] });
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** "2026-11-27" → "November 27, 2026" (no timezone shift) */
export function formatPostDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[m - 1]} ${day}, ${y}`;
}
