import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import LanguageSwitcher from '../components/LanguageSwitcher';
import Spinner from '../components/Spinner';
import type { LessonSummary } from '../api/types';

export default function Lessons() {
  const { t, lang } = useI18n();
  const [rows, setRows] = useState<LessonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.lessons(lang)
      .then((res) => {
        if (!cancelled) setRows(res.data as LessonSummary[]);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white">
        <div className="max-w-4xl mx-auto px-4 py-5 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold">{t('lesson.title')}</h1>
            <p className="text-xs text-slate-400">{t('lesson.subtitle')}</p>
          </div>
          <LanguageSwitcher dark />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6">
        {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}
        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <div className="card p-10 text-center text-sm text-gray-500">{t('lesson.empty')}</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {rows.map((l) => (
              <Link key={l.id} to={`/lessons/${l.slug}`} className="card p-4 hover:shadow-md transition-shadow">
                <div className="flex gap-4">
                  {l.coverPath && (
                    <img src={l.coverPath} alt="" className="h-20 w-28 object-contain rounded border bg-slate-50 shrink-0" />
                  )}
                  <div className="min-w-0">
                    {l.category && (
                      <span className="text-[10px] font-bold uppercase tracking-wide text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                        {l.category}
                      </span>
                    )}
                    <h2 className="font-bold text-gray-900 mt-1 leading-snug">{l.title}</h2>
                    {l.summary && <p className="text-xs text-gray-500 mt-1 line-clamp-3">{l.summary}</p>}
                    <p className="text-[11px] text-gray-400 mt-2">
                      {t('lesson.blocksCount').replace('{n}', String(l.blockCount))} ·{' '}
                      {t('lesson.quizCount').replace('{n}', String(l.quizCount))}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}