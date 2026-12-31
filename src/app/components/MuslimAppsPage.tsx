import { ArrowLeft, ArrowUpRight, Mail } from 'lucide-react';
import { APP_SECTIONS, appStoreUrl, playStoreUrl, type MuslimApp } from '../content/muslimApps';

interface MuslimAppsPageProps {
  onBack: () => void;
}

const SUGGEST_HREF = `mailto:admin@TampaRamadan.com?subject=${encodeURIComponent('An app for the Daimun apps page')}`;

function AppCard({ app }: { app: MuslimApp }) {
  const links = [
    app.ios && { label: 'App Store', href: appStoreUrl(app.ios) },
    app.android && { label: 'Google Play', href: playStoreUrl(app.android) },
    app.web && { label: 'Website', href: app.web },
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <li className="flex gap-4 p-4 sm:p-5">
      <img
        src={`/app-icons/${app.id}.jpg`}
        alt=""
        width={56}
        height={56}
        loading="lazy"
        className="shrink-0 w-14 h-14 rounded-[13px] ring-1 ring-black/10 dark:ring-white/10"
      />
      <div className="min-w-0 flex-1">
        <h3 className="text-[16px] font-semibold leading-tight text-gray-900 dark:text-white">{app.name}</h3>
        {app.maker && <p className="mt-0.5 text-[13px] text-gray-500 dark:text-white/50">{app.maker}</p>}
        <p className="mt-1.5 text-[14px] leading-relaxed text-gray-600 dark:text-white/60">{app.body}</p>
        {app.usedHere && (
          <p className="mt-1.5 text-[13px] font-medium text-emerald-700 dark:text-emerald-400">
            Used by masajid on Daimun
          </p>
        )}
        {app.note && <p className="mt-1.5 text-[13px] text-gray-500 dark:text-white/50">{app.note}</p>}
        {/* On a phone the row starts under the icon, so all three fit on one line */}
        <div className="mt-3 -ml-[72px] sm:ml-0 flex flex-wrap gap-2">
          {links.map(({ label, href }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${app.name}: ${label}`}
              className="inline-flex items-center min-h-[36px] px-3.5 rounded-full text-[13px] font-medium bg-gray-100 text-gray-800 hover:bg-gray-200 dark:bg-white/[0.08] dark:text-white/85 dark:hover:bg-white/[0.14] transition-colors"
            >
              {label}
            </a>
          ))}
        </div>
      </div>
    </li>
  );
}

/** Other apps worth knowing about, by other people. The list lives in content/muslimApps.ts. */
export function MuslimAppsPage({ onBack }: MuslimAppsPageProps) {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#0A0A0A]">
      <header className="sticky top-0 z-40 bg-white/80 dark:bg-black/60 backdrop-blur-xl border-b border-gray-200/60 dark:border-white/[0.06]">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-gray-100 dark:hover:bg-white/[0.08] transition-colors -ml-1"
            aria-label="Go back"
          >
            <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-white/60" />
          </button>
          <span className="flex-1 text-[15px] font-semibold text-gray-900 dark:text-white/90 truncate">Muslim apps</span>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pb-16 pt-7 space-y-8">
        <div className="px-1">
          <h1 className="text-[26px] sm:text-[30px] font-semibold leading-[1.15] text-gray-900 dark:text-white">
            Other apps worth having
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-gray-600 dark:text-white/60">
            Free apps other Muslims have built for finding a masjid, reading Quran and everyday life. Nobody pays to be
            listed here.
          </p>
        </div>

        {APP_SECTIONS.map((section) => (
          <section key={section.id} aria-labelledby={`apps-${section.id}`}>
            <h2 id={`apps-${section.id}`} className="px-1 text-[18px] font-semibold text-gray-900 dark:text-white">
              {section.title}
            </h2>
            {section.intro && (
              <p className="px-1 mt-1 text-[14px] leading-relaxed text-gray-500 dark:text-white/50">{section.intro}</p>
            )}
            <ul className="mt-3 rounded-2xl bg-white dark:bg-[#161616] border border-gray-200 dark:border-white/[0.08] divide-y divide-gray-100 dark:divide-white/[0.06] overflow-hidden">
              {section.apps.map((app) => <AppCard key={app.id} app={app} />)}
            </ul>
            {section.more && (
              <a
                href={section.more.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 px-1 inline-flex items-center gap-1 text-[14px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                {section.more.label}
                <ArrowUpRight className="w-4 h-4" />
              </a>
            )}
          </section>
        ))}

        <section className="p-5 rounded-2xl bg-white dark:bg-[#161616] border border-gray-200 dark:border-white/[0.08]">
          <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">Know one we should add?</h2>
          <p className="mt-1 text-[14px] leading-relaxed text-gray-600 dark:text-white/60">
            Send us its name and what you use it for. If you built it, tell us that too.
          </p>
          <a
            href={SUGGEST_HREF}
            className="mt-3 inline-flex items-center gap-2 min-h-[40px] px-4 rounded-full text-[14px] font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
          >
            <Mail className="w-4 h-4" />
            Suggest an app
          </a>
        </section>

        <p className="px-1 text-[12px] leading-relaxed text-gray-500 dark:text-white/40">
          These apps are made and run by other people, and their names and icons belong to them. Check times with your
          masjid if something looks off.
        </p>
      </main>
    </div>
  );
}
