import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import { useI18n } from '../../i18n';
import PortalHeader from '../../components/PortalHeader';
import Spinner from '../../components/Spinner';
import type { PortalCourseItem } from '../../api/types';

/** The portal home: every published course, open or locked, with progress. */
export default function PortalDashboard() {
  const { t, lang } = useI18n();
  const [courses, setCourses] = useState<PortalCourseItem[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    studentApi
      .courses(lang)
      .then((res) => setCourses(res.data))
      .catch((e: Error) => setError(e.message));
  }, [lang]);

  return (
    <div className="min-h-screen bg-slate-100">
      <PortalHeader />
      <main className="max-w-4xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">{t('portal.myCourses')}</h1>
            <p className="text-sm text-gray-500">{t('portal.myCoursesHint')}</p>
          </div>
          <Link to="/portal/shop" className="btn-primary text-sm">
            {t('portal.shop.open')}
          </Link>
        </div>

        {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}
        {!courses ? (
          <Spinner />
        ) : courses.length === 0 ? (
          <div className="card p-10 text-center text-sm text-gray-500">{t('portal.noCourses')}</div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {courses.map((c) => {
              const locked = !c.hasAccess && (c.priceRwf ?? 0) > 0;
              return (
                <article key={c.id} className="card p-5 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {c.category && (
                        <span className="text-[10px] font-bold uppercase tracking-wide text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                          {c.category}
                        </span>
                      )}
                      <h2 className="text-base font-bold text-gray-900 mt-1 leading-snug">{c.title}</h2>
                      {c.summary && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{c.summary}</p>}
                    </div>
                    {locked ? (
                      <span className="shrink-0 text-xs font-black text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">
                        {c.priceRwf?.toLocaleString()} RWF
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs font-black text-brand-700 bg-brand-50 rounded-full px-2.5 py-1">
                        {c.percent}%
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 mt-3 text-[11px] text-gray-400 font-semibold">
                    <span>{t('portal.lessonCount').replace('{n}', String(c.lessonCount))}</span>
                    <span>{t('portal.examCount').replace('{n}', String(c.examCount))}</span>
                    {!locked && <span className="text-brand-700">{c.percent}%</span>}
                  </div>

                  <div className="mt-auto pt-4">
                    {locked ? (
                      <Link to="/portal/shop" className="btn-primary text-sm w-full block text-center">
                        {t('portal.buy')}
                      </Link>
                    ) : (
                      <Link to={`/portal/course/${c.code}`} className="btn-secondary text-sm w-full block text-center">
                        {c.percent > 0 ? t('portal.continue') : t('portal.open')} →
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
