import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { studentApi } from '../../api/student';
import { useI18n } from '../../i18n';
import PortalHeader from '../../components/PortalHeader';
import Spinner from '../../components/Spinner';
import type { PortalCourse } from '../../api/types';

/** One course: ordered lessons with progress, plus the buy wall when locked. */
export default function PortalCourse() {
  const { t, lang } = useI18n();
  const { code } = useParams();
  const [course, setCourse] = useState<PortalCourse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    studentApi
      .course(code!, lang)
      .then((res) => setCourse(res.data))
      .catch((e: Error) => setError(e.message));
  }, [code, lang]);

  const locked = course ? !course.hasAccess && (course.priceRwf ?? 0) > 0 : false;

  return (
    <div className="min-h-screen bg-slate-100">
      <PortalHeader />
      <main className="max-w-4xl mx-auto px-4 py-6">
        <Link to="/portal" className="text-xs text-gray-400 hover:text-gray-600">
          ← {t('portal.myCourses')}
        </Link>

        {error && <div className="mt-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}
        {!course && !error && <Spinner />}

        {course && (
          <>
            <div className="flex items-start justify-between gap-3 mt-2 mb-5">
              <div className="min-w-0">
                {course.category && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                    {course.category}
                  </span>
                )}
                <h1 className="text-xl font-bold text-gray-900 mt-1">{course.title}</h1>
                {course.summary && <p className="text-sm text-gray-500 mt-1">{course.summary}</p>}
                <div className="flex items-center gap-3 mt-2 text-[11px] font-semibold text-gray-400">
                  <span>{t('portal.lessonCount').replace('{n}', String(course.stats.lessonCount))}</span>
                  <span>{t('portal.readCount').replace('{n}', String(course.stats.lessonsRead))}</span>
                  <span className="text-brand-700">{course.stats.percent}%</span>
                </div>
              </div>
              {!locked && (
                <div className="text-right shrink-0">
                  <p className="text-2xl font-black text-brand-700">{course.stats.percent}%</p>
                  <div className="h-2 w-28 rounded-full bg-gray-200 overflow-hidden mt-1">
                    <div className="h-full bg-brand-600" style={{ width: `${course.stats.percent}%` }} />
                  </div>
                </div>
              )}
            </div>

            {locked ? (
              <div className="card p-6 text-center">
                <p className="text-sm text-gray-600 mb-1">{t('portal.lockedHint')}</p>
                <p className="text-xl font-black text-amber-700 mb-4">{course.priceRwf?.toLocaleString()} RWF</p>
                <Link to="/portal/shop" className="btn-primary text-sm inline-block">
                  {t('portal.buy')}
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {course.lessons.map((l) =>
                  l.unlocked ? (
                    <Link
                      key={l.id}
                      to={`/portal/lesson/${l.slug}`}
                      state={{ courseCode: course.code }}
                      className="card px-4 py-3 flex items-center gap-3 hover:border-brand-300 transition-colors"
                    >
                      <span
                        className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-xs font-black ${
                          l.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-50 text-brand-700'
                        }`}
                      >
                        ✓
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-gray-900 truncate">{l.title}</p>
                        <p className="text-[11px] text-gray-400">
                          {t('portal.sectionsCount').replace('{n}', String(l.blockCount))}
                          {l.quizCount > 0 && ` · ${t('portal.questionsCount').replace('{n}', String(l.quizCount))}`}
                          {!l.passed && l.maxTrials > 0 && (
                            <span className={`ml-2 font-bold ${l.attemptsUsed >= l.maxTrials ? 'text-red-600' : 'text-amber-600'}`}>
                              {t('portal.attemptsLeft').replace('{n}', String(Math.max(0, l.maxTrials - l.attemptsUsed)))}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`text-xs font-black ${
                            l.progress.percent === 100 ? 'text-emerald-600' : l.progress.percent > 0 ? 'text-brand-700' : 'text-gray-400'
                          }`}
                        >
                          {l.progress.percent}%
                        </span>
                        <div className="h-1.5 w-16 rounded-full bg-gray-100 overflow-hidden mt-1">
                          <div
                            className={`h-full ${l.progress.percent === 100 ? 'bg-emerald-500' : 'bg-brand-500'}`}
                            style={{ width: `${l.progress.percent}%` }}
                          />
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <div key={l.id} className="card px-4 py-3 flex items-center gap-3 bg-gray-50 opacity-80">
                      <span className="h-8 w-8 shrink-0 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center text-xs">
                        🔒
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-gray-400 truncate">{l.title}</p>
                        <p className="text-[11px] text-gray-400">
                          {l.maxTrials > 0 && !l.passed && l.attemptsUsed >= l.maxTrials
                            ? t('portal.attemptsLocked')
                            : t('portal.sequentialLocked')}
                        </p>
                      </div>
                    </div>
                  ),
                )}
                {course.lessons.length === 0 && (
                  <div className="card p-8 text-center text-sm text-gray-500">{t('portal.noLessons')}</div>
                )}
              </div>
            )}

            {course.exams.length > 0 && !locked && (
              <div className="card p-4 mt-5">
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">{t('portal.courseExams')}</p>
                <div className="flex flex-wrap gap-2">
                  {course.exams.map((ex) => (
                    <span key={ex.id} className="text-xs font-semibold text-gray-600 bg-slate-100 rounded-full px-3 py-1">
                      {ex.title} · {ex.numQuestions}Q · {ex.timerMinutes}m · {ex.passPercent}%
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-gray-400 mt-2">{t('portal.examsAtStation')}</p>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
