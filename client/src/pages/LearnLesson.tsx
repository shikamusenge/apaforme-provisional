import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import LanguageSwitcher from '../components/LanguageSwitcher';
import LessonVideo from '../components/LessonVideo';
import Spinner from '../components/Spinner';
import type {
  ExamQuestionPayload,
  LearnCourse as LearnCourseData,
  LearnLessonDetail,
  LearnProgress,
} from '../api/types';

const LETTERS = ['A', 'B', 'C', 'D'] as const;
type Letter = (typeof LETTERS)[number];
type Tab = 'content' | 'exercise' | 'progress';

const token = () => localStorage.getItem('pcToken') ?? '';

const emptyProgress: LearnProgress = {
  contentRead: false,
  answeredCount: 0,
  correctCount: 0,
  quizCount: 0,
  bestPercent: null,
  lastPercent: null,
  quizAttempts: 0,
  completedAt: null,
  percent: 0,
};

export default function LearnLesson() {
  const { t, lang } = useI18n();
  const { slug } = useParams();
  const navigate = useNavigate();

  const [course, setCourse] = useState<LearnCourseData | null>(null);
  const [lesson, setLesson] = useState<LearnLessonDetail | null>(null);
  const [progress, setProgress] = useState<LearnProgress>(emptyProgress);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('content');
  /** letter picked per question — seeded from the server so a refresh resumes */
  const [picked, setPicked] = useState<Record<string, Letter>>({});
  /** questions already graded (answered at least once) and now locked */
  const [locked, setLocked] = useState<Record<string, boolean>>({});
  const [busyQuestion, setBusyQuestion] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const markedRef = useRef(false);

  const load = useCallback(() => {
    if (!token()) {
      navigate('/pc', { replace: true });
      return;
    }
    setLoading(true);
    setError('');
    Promise.all([api.pcCourse(token(), lang), api.pcCourseLesson(token(), slug!, lang)])
      .then(([courseRes, lessonRes]) => {
        const l = lessonRes.data;
        setCourse(courseRes.data);
        setLesson(l);
        setProgress(l.progress ?? emptyProgress);
        const p: Record<string, Letter> = {};
        const lock: Record<string, boolean> = {};
        for (const q of l.quiz) {
          if (q.selected) {
            p[q.id] = q.selected;
            lock[q.id] = true;
          }
        }
        setPicked(p);
        setLocked(lock);
        markedRef.current = Boolean(l.progress?.contentRead);
        setTab('content');
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [lang, slug, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  const quiz: ExamQuestionPayload[] = lesson?.quiz ?? [];
  const total = quiz.length;
  const answered = progress.answeredCount;
  const score = progress.correctCount;

  const neighbours = (() => {
    if (!course || !lesson) return { prev: null, next: null };
    const i = course.lessons.findIndex((l) => l.id === lesson.id);
    return {
      prev: i > 0 ? course.lessons[i - 1] : null,
      next: i >= 0 && i < course.lessons.length - 1 ? course.lessons[i + 1] : null,
    };
  })();

  /** Answer one question: instant feedback, saved server-side, then locked. */
  const choose = async (q: ExamQuestionPayload, letter: Letter) => {
    if (locked[q.id] || busyQuestion) return;
    setBusyQuestion(q.id);
    try {
      const res = await api.pcLessonAnswer(token(), slug!, q.id, letter);
      setPicked((p) => ({ ...p, [q.id]: letter }));
      setLocked((c) => ({ ...c, [q.id]: true }));
      setProgress(res.progress);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyQuestion(null);
    }
  };

  /** Mark the content as read — used by the button and by scrolling to the end. */
  const markRead = async () => {
    if (progress.contentRead || marking) return;
    setMarking(true);
    try {
      const res = await api.pcLessonRead(token(), slug!);
      setProgress(res.progress);
      markedRef.current = true;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMarking(false);
    }
  };

  // Reading the page to its end counts as reading the lesson.
  useEffect(() => {
    if (tab !== 'content' || progress.contentRead || !lesson) return;
    const onScroll = () => {
      if (markedRef.current) return;
      const bottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 240;
      if (bottom) void markRead();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, progress.contentRead, lesson]);

  const retry = async () => {
    if (!window.confirm(t('learn.retryConfirm'))) return;
    try {
      const res = await api.pcLessonReset(token(), slug!);
      setPicked({});
      setLocked({});
      setProgress(res.progress);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <Link to="/learn" className="text-xs text-slate-400 hover:text-white block truncate">
              ← {course?.title ?? t('learn.allLessons')}
            </Link>
            <h1 className="text-sm font-bold truncate">{lesson?.title}</h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-bold text-brand-200">{progress.percent}%</span>
            <LanguageSwitcher dark />
          </div>
        </div>
        <div className="h-1 bg-slate-800">
          <div className="h-full bg-brand-500 transition-all" style={{ width: `${progress.percent}%` }} />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5">
        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>
        )}

        {lesson && (
          <>
            {lesson.coverPath && (
              <img
                src={lesson.coverPath}
                alt=""
                className="w-full max-h-52 object-contain rounded-xl border bg-white mb-4"
              />
            )}
            <p className="text-sm text-gray-600 mb-4">{lesson.summary}</p>

            {/* Tabs */}
            <div className="flex gap-2 mb-4">
              <button
                onClick={() => setTab('content')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                  tab === 'content' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {t('learn.tab.content')}
              </button>
              {total > 0 && (
                <button
                  onClick={() => setTab('exercise')}
                  className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                    tab === 'exercise' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
                  }`}
                >
                  {t('learn.tab.exercise')} ({answered}/{total})
                </button>
              )}
              <button
                onClick={() => setTab('progress')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                  tab === 'progress' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {t('learn.tab.progress')}
              </button>
            </div>

            {/* ---------------- Content ---------------- */}
            {tab === 'content' && (
              <div className="space-y-4">
                {lesson.blocks.length === 0 ? (
                  <div className="card p-8 text-center text-sm text-gray-500">{t('lesson.noContent')}</div>
                ) : (
                  lesson.blocks.map((b, i) => (
                    <section key={b.id} id={`block-${i}`} className="card p-5">
                      {b.heading && (
                        <h2 className="text-lg font-bold text-gray-900 mb-2 flex items-start gap-2">
                          <span className="text-brand-500 text-sm font-black mt-1">{i + 1}</span>
                          <span>{b.heading}</span>
                        </h2>
                      )}
                      {b.imagePath && (
                        <img src={b.imagePath} alt="" className="max-h-72 object-contain mx-auto mb-3 rounded-lg" />
                      )}
                      {b.body && <div className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{b.body}</div>}
                      <div className="mt-3">
                        <LessonVideo url={b.videoUrl} path={b.videoPath} />
                      </div>
                      {!b.heading && !b.body && !b.imagePath && !b.videoUrl && !b.videoPath && (
                        <p className="text-xs text-gray-400">{t('lesson.emptyBlock')} (#{i + 1})</p>
                      )}
                    </section>
                  ))
                )}

                <div className="card p-4 flex items-center justify-between gap-3">
                  {progress.contentRead ? (
                    <span className="text-sm font-semibold text-emerald-700">✓ {t('learn.markedRead')}</span>
                  ) : (
                    <span className="text-xs text-gray-500">{t('learn.progressHint')}</span>
                  )}
                  {!progress.contentRead && (
                    <button className="btn-secondary text-sm shrink-0" disabled={marking} onClick={() => void markRead()}>
                      {t('learn.markRead')}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ---------------- Exercise: all questions on one page ---------------- */}
            {tab === 'exercise' && (
              <div>
                <div className="card p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm text-gray-600">
                    <span className="font-bold text-gray-900">
                      {t('learn.exerciseAnswered').replace('{answered}', String(answered)).replace('{total}', String(total))}
                    </span>
                    {answered === total && total > 0 && (
                      <span className="ml-3 font-bold text-emerald-600">
                        {t('learn.exerciseScore')
                          .replace('{correct}', String(score))
                          .replace('{total}', String(total))}
                      </span>
                    )}
                  </div>
                  {answered > 0 && (
                    <button className="btn-secondary text-xs" onClick={() => void retry()}>
                      ↺ {t('learn.retry')}
                    </button>
                  )}
                </div>

                <div className="space-y-4">
                  {quiz.map((q, qi) => {
                    const isLocked = Boolean(locked[q.id]);
                    const chosen = picked[q.id];
                    return (
                      <article key={q.id} className="card p-5">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-bold text-brand-700 bg-brand-50 rounded-full px-3 py-1">
                            {t('lesson.question')} {qi + 1} {t('exam.of')} {total}
                          </span>
                          <span className="text-xs font-mono text-gray-400">№ {q.number}</span>
                        </div>

                        {q.imagePath && (
                          <div className="mb-3 bg-slate-50 border rounded-xl p-3 flex justify-center">
                            <img src={q.imagePath} alt="" className="max-h-52 object-contain" />
                          </div>
                        )}
                        <h3 className="text-base font-semibold text-gray-900 mb-3 leading-snug">{txt(q.text, lang)}</h3>

                        <div className="space-y-2">
                          {LETTERS.map((l) => {
                            const text = txt(q.options[l], lang);
                            const optImage = q.optionImages?.[l] ?? null;
                            if (!text && !optImage) return null;
                            const isChosen = chosen === l;
                            const isKey = q.correctLetter === l;
                            const cls = !isLocked
                              ? isChosen
                                ? 'border-brand-600 bg-brand-50'
                                : 'border-gray-200 bg-white hover:border-brand-300'
                              : isKey
                                ? 'border-emerald-500 bg-emerald-50'
                                : isChosen
                                  ? 'border-red-400 bg-red-50'
                                  : 'border-gray-200 bg-white opacity-70';
                            return (
                              <button
                                key={l}
                                disabled={isLocked || Boolean(busyQuestion)}
                                onClick={() => void choose(q, l)}
                                className={`w-full text-left flex items-center gap-3 rounded-xl border-2 px-4 py-2.5 transition-all ${cls}`}
                              >
                                <span
                                  className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center font-bold text-sm ${
                                    isLocked && isKey
                                      ? 'bg-emerald-600 text-white'
                                      : isChosen
                                        ? 'bg-brand-600 text-white'
                                        : 'bg-gray-100 text-gray-600'
                                  }`}
                                >
                                  {l}
                                </span>
                                {optImage && (
                                  <img src={optImage} alt="" className="h-9 w-11 object-contain border rounded bg-slate-50" />
                                )}
                                {text && <span className="text-sm text-gray-800">{text}</span>}
                                {isLocked && isKey && <span className="ml-auto text-xs font-bold text-emerald-700">✓</span>}
                                {isLocked && isChosen && !isKey && (
                                  <span className="ml-auto text-xs font-bold text-red-600">✗</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ---------------- Progress ---------------- */}
            {tab === 'progress' && (
              <div className="space-y-4">
                <div className="card p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-semibold text-gray-700">{t('learn.overall')}</span>
                    <span className="text-2xl font-black text-brand-700">{progress.percent}%</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
                    <div className="h-full bg-brand-600 rounded-full" style={{ width: `${progress.percent}%` }} />
                  </div>
                  <p className="text-xs text-gray-400 mt-2">{t('learn.progressHint')}</p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="card p-4 text-center">
                    <div className="text-xl font-black text-gray-900">
                      {progress.contentRead ? '✓' : '—'}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                      {t('learn.markRead')}
                    </div>
                  </div>
                  <div className="card p-4 text-center">
                    <div className="text-xl font-black text-gray-900">
                      {answered}/{total}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                      {t('learn.tab.exercise')}
                    </div>
                  </div>
                  <div className="card p-4 text-center">
                    <div className="text-xl font-black text-emerald-600">{progress.bestPercent !== null ? `${Math.round(progress.bestPercent)}%` : '—'}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                      {t('learn.best')}
                    </div>
                  </div>
                  <div className="card p-4 text-center">
                    <div className="text-xl font-black text-gray-900">{progress.quizAttempts}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                      {t('learn.attempts')}
                    </div>
                  </div>
                </div>

                {answered > 0 && (
                  <div className="card p-4 text-sm text-gray-600">
                    {t('learn.exerciseScore').replace('{correct}', String(score)).replace('{total}', String(total))}
                    {progress.lastPercent !== null && (
                      <span className="ml-2 text-gray-400">
                        · {t('learn.last')}: {Math.round(progress.lastPercent)}%
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Prev / next lesson */}
            <div className="flex items-center justify-between gap-3 mt-6 mb-4">
              {neighbours.prev ? (
                <Link to={`/learn/${neighbours.prev.slug}`} className="btn-secondary text-sm">
                  ← {neighbours.prev.title}
                </Link>
              ) : (
                <Link to="/learn" className="btn-ghost text-sm">
                  ← {t('learn.allLessons')}
                </Link>
              )}
              {neighbours.next && (
                <Link to={`/learn/${neighbours.next.slug}`} className="btn-primary text-sm">
                  {neighbours.next.title} →
                </Link>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

/** Pick the student's language out of a localized payload, with fallbacks. */
function txt(value: { en: string; fr: string; ki: string } | undefined, lang: string): string {
  if (!value) return '';
  return value[lang as 'en' | 'fr' | 'ki'] || value.en || value.fr || value.ki;
}
