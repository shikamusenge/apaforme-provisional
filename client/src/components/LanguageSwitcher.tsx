import { useI18n, type LangCode } from '../i18n';

const opts: { code: LangCode; label: string; short: string }[] = [
  { code: 'ki', label: 'Kinyarwanda', short: 'KN' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'fr', label: 'Français', short: 'FR' },
];

export default function LanguageSwitcher({ dark = false, className = '' }: { dark?: boolean; className?: string }) {
  const { lang, switchLang } = useI18n();

  return (
    <div className={`flex justify-center gap-1 mb-6 ${dark ? 'text-white' : 'text-gray-700'} ${className}`}>
      {opts.map((o) => (
        <button
          key={o.code}
          onClick={() => switchLang(o.code)}
          title={o.label}
          className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
            lang === o.code
              ? dark
                ? 'bg-white text-brand-700 shadow'
                : 'bg-brand-600 text-white shadow'
              : dark
                ? 'bg-white/10 hover:bg-white/20 text-white/80'
                : 'bg-gray-100 hover:bg-gray-200 text-gray-600'
          }`}
        >
          {o.short}
        </button>
      ))}
    </div>
  );
}