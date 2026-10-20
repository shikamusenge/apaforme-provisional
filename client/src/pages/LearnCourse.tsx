import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import LanguageSwitcher from '../components/LanguageSwitcher';
import Spinner from '../components/Spinner';
import type { LearnCourse as LearnCourseData, LearnLessonSummary } from '../api/types';

const token = () => localStorage.getItem('pcToken') ?? '';

/** Status pill: locked / not started / content read / passed / everything done. */
function StatusChip({ lesson, label }: { lesson: LearnLessonSummary; label: (k: string) => string }) {
  const { progress, quizCount } = lesson;
  if (!lesson.unlocked) {
    return (
      <span className="shrink-0 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">
        🔒 {label('learn.status.locked')}
      </span>
    );
  }
  if (lesson.passed) {
    return (
      <span className="shrink-0 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">
        ✓ {label('learn.status.passed')}
      </span>
    );
  }
  const done = progress.contentRead && (quizCount === 0 || progress.answeredCount === quizCount);
  if (done) {
    return (
      <span className="shrink-0 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">
        ✓ {label('learn.status.done')}
      </span>
    );
  }
  if (progress.contentRead || progress.answeredCount > 0) {
    return (
      <span className="shrink-0 text-[11px] font-bold text-brand-700 bg-brand-50 border border-brand-200 rounded-full px-2.5 py-1">
        {label('learn.status.read')}
      </span>
    );
  }
  return (
    <span className="shrink-0 text-[11px] font-semibold text-gray-500 bg-gray-50 border border-gray-200 rounded-full px-2.5 py-1">
      {label('learn.status.notStarted')}
    </span>
  );
}

export default function LearnCourse() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [course, setCourse] = useState<LearnCourseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    if (!token()) {
      navigate('/pc', { replace: true });
      return;
    }
    setLoading(true);
    setError('');
    api
      .pcCourse(token(), lang)
      .then((res) => setCourse(res.data))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [lang, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  /** First unlocked lesson that is not fully done — where "Continue" should take them. */
  const nextLesson = course?.lessons.find(
    (l) =>
      l.unlocked && !(l.progress.contentRead && (l.quizCount === 0 || l.progress.answeredCount === l.quizCount)),
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <Link to="/pc" className="text-sm text-slate-300 hover:text-white">
            ← {t('learn.back')}
          </Link>
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold">{t('learn.title')}</span>
            <LanguageSwitcher dark />
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>
        )}

        {!course ? (
          <div className="card p-10 text-center text-sm text-gray-500">{t('learn.noCourse')}</div>
        ) : (
          <>
            {/* Course hero + overall progress */}
            <section className="card p-5 mb-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="min-w-0">
                  {course.category && (
                    <span className="text-[10px] font-bold uppercase tracking-wide text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                      {course.category}
                    </span>
                  )}
                  <h1 className="text-2xl font-bold text-gray-900 mt-1">{course.title}</h1>
                  {course.summary && <p className="text-sm text-gray-600 mt-1">{course.summary}</p>}
                </div>
                <div className="text-right">
                  <div className="text-3xl font-black text-brand-700 leading-none">{course.stats.percent}%</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                    {t('learn.overall')}
                  </div>
                </div>
              </div>

              <div className="mt-4 h-2.5 rounded-full bg-gray-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all"
                  style={{ width: `${course.stats.percent}%` }}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-gray-500">
                <span>📚 {t('learn.lessonsRead').replace('{n}', String(course.stats.lessonsRead))}</span>
                <span>✅ {t('learn.exercisesDone').replace('{n}', String(course.stats.exercisesDone))}</span>
              </div>

              {nextLesson && (
                <button className="btn-primary mt-4 w-full py-3" onClick={() => navigate(`/learn/${nextLesson.slug}`)}>
                  ▶ {t('learn.continue')} — {nextLesson.title}
                </button>
              )}
            </section>

            {/* Lesson list */}
            <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">{t('learn.lessons')}</h2>
            {course.lessons.length === 0 ? (
              <div className="card p-8 text-center text-sm text-gray-500">{t('lesson.empty')}</div>
            ) : (
              <div className="space-y-3">
                {course.lessons.map((l) => {
                  const row = (
                    <>
                      <div
                        className={`h-9 w-9 shrink-0 rounded-full border flex items-center justify-center font-bold text-sm transition-colors ${
                          l.unlocked
                            ? 'bg-brand-50 border-brand-200 text-brand-700 group-hover:bg-brand-600 group-hover:text-white group-hover:border-brand-600'
                            : 'bg-gray-50 border-gray-200 text-gray-400'
                        }`}
                      >
                        {l.unlocked ? l.position : '🔒'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className={`font-bold leading-snug ${l.unlocked ? 'text-gray-900' : 'text-gray-400'}`}>
                            {l.title}
                          </h3>
                          <StatusChip lesson={l} label={t} />
                        </div>
                        {l.summary && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{l.summary}</p>}
                        <p className="text-[11px] text-gray-400 mt-1.5">
                          {t('learn.sections').replace('{n}', String(l.blockCount))} ·{' '}
                          {t('learn.questions').replace('{n}', String(l.quizCount))}
                          {l.unlocked ? (
                            <>
                              {l.progress.bestPercent !== null && (
                                <span className="ml-2 font-bold text-emerald-600">
                                  {t('learn.best')}: {Math.round(l.progress.bestPercent)}%
                                </span>
                              )}
                            </>
                          ) : l.maxTrials > 0 && !l.passed && l.attemptsUsed >= l.maxTrials ? (
                            <span className="ml-2 text-red-600 font-semibold">{t('learn.attemptsLocked')}</span>
                          ) : (
                            <span className="ml-2 text-amber-600 font-semibold">{t('learn.sequentialLocked')}</span>
                          )}
                        </p>
                        {l.unlocked && (
                          <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${l.progress.percent === 100 ? 'bg-emerald-500' : 'bg-brand-500'}`}
                              style={{ width: `${l.progress.percent}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </>
                  );
                  const lockedHint = l.unlocked
                    ? !l.passed &&
                      l.maxTrials > 0 && (
                        <p className="text-[11px] text-amber-700 mt-1 font-semibold">
                          {t('learn.attemptsLeft').replace('{n}', String(Math.max(0, l.maxTrials - l.attemptsUsed)))}
                        </p>
                      )
                    : null;
                  return l.unlocked ? (
                    <Link
                      key={l.id}
                      to={`/learn/${l.slug}`}
                      className="card p-4 flex gap-4 hover:shadow-md transition-shadow group"
                    >
                      {row}
                      {lockedHint}
                    </Link>
                  ) : (
                    <div key={l.id} className="card p-4 flex gap-4 opacity-80 bg-gray-50">
                      {row}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Exams that belong to this course */}
            {course.exams.length > 0 && (
              <div className="mt-6">
                <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">
                  {t('learn.exams')}
                </h2>
                <div className="card p-4 text-sm text-gray-600 space-y-1.5">
                  {course.exams.map((ex) => (
                    <div key={ex.id} className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-gray-800">{ex.title}</span>
                      <span className="text-xs text-gray-400 shrink-0">
                        {ex.numQuestions}Q · {ex.timerMinutes}m · {ex.passPercent}%
                      </span>
                    </div>
                  ))}
                  <p className="text-[11px] text-gray-400 pt-1">🔒 {t('pc.lockedByCourse')}</p>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
