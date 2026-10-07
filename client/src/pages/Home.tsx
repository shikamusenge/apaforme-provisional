import { Link } from 'react-router-dom';
import { useI18n } from '../i18n';
import LanguageSwitcher from '../components/LanguageSwitcher';

const APAFORMEDS = 'https://apaformeds.com';

interface Feature {
  key: string;
  desc: string;
  num: string;
}

const FEATURES: Feature[] = [
  { key: 'home.features.station', desc: 'home.features.stationDesc', num: '01' },
  { key: 'home.features.trilingual', desc: 'home.features.trilingualDesc', num: '02' },
  { key: 'home.features.bank', desc: 'home.features.bankDesc', num: '03' },
  { key: 'home.features.practice', desc: 'home.features.practiceDesc', num: '04' },
  { key: 'home.features.portal', desc: 'home.features.portalDesc', num: '05' },
  { key: 'home.features.admin', desc: 'home.features.adminDesc', num: '06' },
];

const NAV = [
  { to: '/pc', label: 'home.nav.station' },
  { to: '/lessons', label: 'home.nav.lessons' },
  { to: '/portal', label: 'home.nav.portal' },
  { to: '/admin/login', label: 'home.nav.admin' },
];

/** Public landing page: advertises Provisiona and links into it, plus the
 *  partner site apaformeds.com. Static — no API calls. */
export default function Home() {
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      {/* ---------------- header ---------------- */}
      <header className="bg-slate-900 text-white sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <span className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center font-black text-sm">R</span>
            <span className="font-bold text-sm">Provisiona</span>
          </Link>

          <nav className="hidden sm:flex items-center gap-1">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
              >
                {t(n.label)}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <LanguageSwitcher dark />
            <Link to="/portal/login" className="btn-primary text-xs !py-1.5 !px-3 hidden sm:inline-flex">
              {t('home.nav.portal')}
            </Link>
          </div>
        </div>
      </header>

      {/* ---------------- hero ---------------- */}
      <section className="bg-gradient-to-br from-slate-900 via-slate-800 to-brand-800 text-white">
        <div className="max-w-6xl mx-auto px-4 py-14 md:py-20 grid gap-10 md:grid-cols-2 md:items-center">
          <div>
            <span className="inline-block text-[11px] font-bold uppercase tracking-widest text-brand-200 bg-white/10 rounded-full px-3 py-1">
              {t('home.hero.badge')}
            </span>
            <h1 className="text-3xl md:text-4xl font-black leading-tight mt-4">{t('home.hero.title')}</h1>
            <p className="text-sm md:text-base text-slate-300 mt-4 leading-relaxed">{t('home.hero.lead')}</p>

            <div className="flex flex-wrap gap-3 mt-7">
              <Link to="/pc" className="btn-primary text-sm">
                {t('home.hero.ctaStation')} →
              </Link>
              <Link
                to="/lessons"
                className="btn text-sm bg-white/10 text-white hover:bg-white/20 focus:ring-brand-400 border border-white/20"
              >
                {t('home.hero.ctaLessons')}
              </Link>
              <Link
                to="/portal"
                className="btn text-sm bg-white/10 text-white hover:bg-white/20 focus:ring-brand-400 border border-white/20"
              >
                {t('home.hero.ctaPortal')}
              </Link>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-2 mt-7 text-xs text-slate-300">
              <span>✓ {t('home.hero.statStation')}</span>
              <span>✓ {t('home.hero.statLangs')}</span>
              <span>✓ {t('home.hero.statPractice')}</span>
            </div>
          </div>

          <div className="card !bg-white/95 !border-white/20 p-6 shadow-2xl">
            <p className="text-[11px] font-bold uppercase tracking-widest text-brand-700">{t('home.promo.kicker')}</p>
            <h2 className="text-xl font-black text-gray-900 mt-2">{t('home.promo.title')}</h2>
            <p className="text-sm text-gray-600 mt-2 leading-relaxed">{t('home.promo.copy')}</p>
            <Link to="/lessons" className="btn-primary text-sm mt-4 inline-flex">
              {t('home.promo.cta')} →
            </Link>

            <div className="border-t border-gray-100 mt-5 pt-4">
              <h3 className="text-base font-bold text-gray-900">{t('home.promo2.title')}</h3>
              <p className="text-xs text-gray-600 mt-1 leading-relaxed">{t('home.promo2.copy')}</p>
              <Link to="/portal" className="btn-secondary text-sm mt-3 inline-flex">
                {t('home.promo2.cta')} →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- advert band ---------------- */}
      <section className="bg-brand-600 text-white">
        <div className="max-w-6xl mx-auto px-4 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="font-bold text-sm">{t('home.ad.title')}</p>
            <p className="text-xs text-brand-100">{t('home.ad.copy')}</p>
          </div>
          <Link to="/pc" className="btn bg-white text-brand-700 hover:bg-brand-50 text-sm shrink-0">
            {t('home.ad.cta')}
          </Link>
        </div>
      </section>

      {/* ---------------- features ---------------- */}
      <section className="max-w-6xl mx-auto px-4 py-12">
        <h2 className="text-xl font-black text-gray-900">{t('home.features.title')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-5">
          {FEATURES.map((f) => (
            <article key={f.key} className="card p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700 text-xs font-black">
                {f.num}
              </span>
              <h3 className="text-sm font-bold text-gray-900 mt-3">{t(f.key)}</h3>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">{t(f.desc)}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ---------------- apaforme partner ---------------- */}
      <section className="max-w-6xl mx-auto px-4 pb-12">
        <div className="card p-6 flex flex-col md:flex-row md:items-center gap-5 justify-between border-brand-200 bg-brand-50/50">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-widest text-brand-700">{t('home.partner.kicker')}</p>
            <h2 className="text-lg font-black text-gray-900 mt-1">{t('home.partner.title')}</h2>
            <p className="text-sm text-gray-600 mt-1 leading-relaxed">{t('home.partner.copy')}</p>
          </div>
          <a
            href={APAFORMEDS}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary text-sm shrink-0 self-start md:self-center"
          >
            {t('home.partner.cta')} ↗
          </a>
        </div>
      </section>

      {/* ---------------- footer ---------------- */}
      <footer className="bg-slate-900 text-slate-400">
        <div className="max-w-6xl mx-auto px-4 py-8 grid gap-6 sm:grid-cols-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-7 w-7 rounded-lg bg-brand-600 flex items-center justify-center font-black text-white text-xs">R</span>
              <span className="font-bold text-sm text-white">Provisiona</span>
            </div>
            <p className="text-xs mt-2 leading-relaxed">{t('home.footer.tagline')}</p>
          </div>

          <div className="sm:text-right">
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">{t('home.footer.title')}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs justify-start sm:justify-end">
              {NAV.map((n) => (
                <Link key={n.to} to={n.to} className="hover:text-white transition-colors">
                  {t(n.label)}
                </Link>
              ))}
              <a href={APAFORMEDS} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                {t('home.footer.partner')}
              </a>
            </div>
          </div>
        </div>
        <div className="border-t border-slate-800">
          <p className="max-w-6xl mx-auto px-4 py-3 text-[11px] text-slate-500">© Provisiona</p>
        </div>
      </footer>
    </div>
  );
}
