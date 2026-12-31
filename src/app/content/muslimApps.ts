/**
 * Other people's apps listed on /apps.
 *
 * To add one: check it is still updated, that both store links open the right
 * maker's app (names are often copied), and describe only what its own listing
 * says. Save its icon as a 192px square in public/app-icons/<id>.jpg.
 */

export interface MuslimApp {
  id: string;
  name: string;
  maker?: string;
  body: string;
  /** App Store numeric id */
  ios?: string;
  /** Google Play package name */
  android?: string;
  web?: string;
  /** Some masajid on Daimun publish their times through this one */
  usedHere?: boolean;
  /** Anything to know before installing, such as paid features */
  note?: string;
}

export interface AppSection {
  id: string;
  title: string;
  intro?: string;
  apps: MuslimApp[];
  more?: { label: string; href: string };
}

export const APP_SECTIONS: AppSection[] = [
  {
    id: 'masjid',
    title: 'Masjid times',
    intro: 'Handy when you travel, or when your masjid sends its announcements through one of these.',
    apps: [
      {
        id: 'mawaqit',
        name: 'MAWAQIT',
        body: 'Prayer and iqama times set by each masjid, in thousands of masajid around the world. A nonprofit project with no ads.',
        ios: '1460522683',
        android: 'com.kanout.mawaqit',
        web: 'https://mawaqit.net',
        usedHere: true,
      },
      {
        id: 'masjidbox',
        name: 'Masjidbox One',
        body: 'Prayer times, announcements, events and live streams from your masjid. No ads.',
        ios: '6502348854',
        android: 'com.masjidbox.one',
        web: 'https://masjidbox.com/one',
        usedHere: true,
      },
      {
        id: 'athan-plus',
        name: 'Athan+',
        maker: 'Masjidal',
        body: 'Athan times wherever you are, and iqama times for masajid that use Masjidal. Also has duas and Islamic radio. No ads.',
        ios: '1524990518',
        android: 'com.masjidal.athanplus',
        web: 'https://mymasjidal.com/pages/athanplus',
        usedHere: true,
      },
      {
        id: 'the-masjid-app',
        name: 'The Masjid App',
        body: 'Look up a masjid by name or city without sharing your location. Some masajid add their events and donation page.',
        ios: '1492838521',
        android: 'com.deeds.themasjidapp',
        web: 'https://themasjidapp.org',
        usedHere: true,
      },
    ],
  },
  {
    id: 'quran',
    title: 'Quran',
    apps: [
      {
        id: 'quran',
        name: 'Quran',
        maker: 'Quran.com',
        body: 'Read the mushaf, listen to different reciters and work on memorizing. No ads.',
        ios: '1118663303',
        android: 'com.quran.labs.androidquran',
        web: 'https://quran.com',
      },
      {
        id: 'tarteel',
        name: 'Tarteel',
        body: 'Listens while you recite from memory, shows each word as you say it and helps you catch mistakes.',
        ios: '1391009396',
        android: 'com.mmmoussa.iqra',
        web: 'https://tarteel.ai',
        note: 'Has in-app purchases',
      },
    ],
    more: { label: 'More Quran apps on Quran.com', href: 'https://quran.com/apps' },
  },
  {
    id: 'daily',
    title: 'Salah and dua',
    apps: [
      {
        id: 'pillars',
        name: 'Pillars',
        body: 'Prayer times and a qibla compass, made by a team that avoids collecting your data. No ads.',
        ios: '1559086853',
        android: 'com.pillars.pillars',
        web: 'https://www.thepillarsapp.com',
      },
      {
        id: 'dhikr-dua',
        name: 'Dhikr & Dua',
        maker: 'Life With Allah',
        body: 'More than 500 duas and adhkar sorted by occasion, each with a translation and transliteration. No ads.',
        ios: '1561598617',
        android: 'com.alifewithallah.app',
        web: 'https://lifewithallah.com/app/',
      },
    ],
  },
  {
    id: 'life',
    title: 'Food and giving',
    apps: [
      {
        id: 'zabihah',
        name: 'Zabihah',
        body: 'Halal restaurants, groceries and butchers near you, with reviews. Call ahead to confirm what is halal.',
        ios: '325383348',
        android: 'com.zabihah.ui',
        web: 'https://www.zabihah.com',
        note: 'Shows ads',
      },
      {
        id: 'launchgood',
        name: 'LaunchGood',
        body: 'Give to fundraisers from Muslims around the world, or start your own.',
        ios: '1113616843',
        android: 'com.launchgood.app',
        web: 'https://www.launchgood.com',
      },
    ],
  },
];

export const appStoreUrl = (id: string) => `https://apps.apple.com/us/app/id${id}`;
export const playStoreUrl = (pkg: string) => `https://play.google.com/store/apps/details?id=${pkg}`;
