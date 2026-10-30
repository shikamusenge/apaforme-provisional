import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n';
import LanguageSwitcher from './LanguageSwitcher';
import LessonVideo from './LessonVideo';
import LessonExamRunner from './LessonExamRunner';
import LessonPracticeRunner from './LessonPracticeRunner';
import PresenterView from './PresenterView';
import { RichText, Heading, stripHeading } from '../lib/richText';
import type {
  ExamQuestionPayload,
  LearnCourse as LearnCourseData,
  LearnLessonDetail,
  LearnProgress,
  LessonExamAttempt,
  LessonExamAttemptHistoryItem,
  LessonExamResult,
  LessonPracticePayload,
} from '../api/types';

const LETTERS = ['A', 'B', 'C', 'D'] as const;
type Letter = (typeof LETTERS)[number];
type Tab = 'slides' | 'content' | 'practice' | 'exercise' | 'exam' | 'history' | 'progress';

export interface LessonPresenterProps {
  /** The course the lesson belongs to; supplies the back link and neighbours. */
  course: LearnCourseData | null;
  lesson: LearnLessonDetail;
  progress: LearnProgress;
  /** Where the back link and "all lessons" link point (e.g. /learn or /portal/course/x). */
  backHref: string;
  backLabel?: string;
  /** Builds the link for another lesson slug (prev/next navigation). */
  lessonHref: (slug: string) => string;
  answer: (questionId: string, letter: Letter) => Promise<LearnProgress>;
  markRead: () => Promise<LearnProgress>;
  reset: () => Promise<LearnProgress>;
  /** The lesson's graded exam (station + portal supply their own calls). */
  examStart?: () => Promise<LessonExamAttempt>;
  examAnswer?: (sessionId: string, questionId: string, letter: Letter | null, timeRemaining: number) => Promise<void>;
  examSubmit?: (sessionId: string) => Promise<LessonExamResult>;
  examHistory?: () => Promise<LessonExamAttemptHistoryItem[]>;
  /** After an attempt: reload the lesson so the pass/unlock state is fresh. */
  onExamFinished?: () => void | Promise<void>;
  /** "Continue" once the exam is passed. */
  onExamContinue?: () => void;
  /** Turn a block's .ppt into an inline PDF preview (converted on demand). */
  slides?: (lessonSlug: string, blockId: string) => Promise<{ presentationPath: string; presentationPdfPath: string | null } | null>;
  /** Convert the whole-lesson deck (current language) on demand for the Slides tab. */
  deckSlides?: () => Promise<{ presentationPath: string; presentationPdfPath: string | null } | null>;
  /** Free practice of the exam questions (no session, no attempt spent). */
  practice?: () => Promise<LessonPracticePayload>;
}

/**
 * The lesson presentation shell shared by the station reader (/learn/:slug)
 * and the student portal (/portal/lesson/:slug): header + block-by-block
 * content slides + exercise + progress tabs. All data loading lives in the
 * parent — this component only owns the view state (tab, step, picks).
 */
export default function LessonPresenter({
  course,
  lesson,
  progress,
  backHref,
  backLabel,
  lessonHref,
  answer,
  markRead,
  reset,
  examStart,
  examAnswer,
  examSubmit,
  examHistory,
  onExamFinished,
  onExamContinue,
  slides,
  deckSlides,
  practice,
}: LessonPresenterProps) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();

  /** A lesson with its own exam replaces the practice exercise with the graded
   *  exam: passing it is what unlocks the next lesson. */
  const examState = lesson.exam ?? null;
  const hasExam = Boolean(examState && examStart && examAnswer && examSubmit);

  /** The whole-lesson deck, when the lesson has one for this language (or a fallback). */
  const deck = lesson.deck ?? null;

  /** First tab to open: the deck is the lesson's content; a lesson without
   *  written content drops the student straight onto what they must do. */
  const initialTab = (l: LearnLessonDetail): Tab => {
    if (l.deck) return 'slides';
    if (!(l.blocks ?? []).length) {
      if (l.exam && examStart && examAnswer && examSubmit) return 'exam';
      if ((l.quiz ?? []).length > 0) return 'exercise';
    }
    return 'content';
  };
  const [tab, setTab] = useState<Tab>(initialTab(lesson));
  /** which block is on screen — the content tab presents one block at a time */
  const [step, setStep] = useState(0);
  /** the current slide surface, so it can be presented full screen */
  const slideRef = useRef<HTMLDivElement>(null);
  /** letter picked per question — seeded from the server so a refresh resumes */
  const [picked, setPicked] = useState<Record<string, Letter>>({});
  /** questions already graded (answered at least once) and now locked */
  const [locked, setLocked] = useState<Record<string, boolean>>({});
  const [busyQuestion, setBusyQuestion] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState('');
  const [liveProgress, setLiveProgress] = useState(progress);
  const [attemptHistory, setAttemptHistory] = useState<LessonExamAttemptHistoryItem[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  // a different lesson (or a reload of the same one) starts a fresh presentation
  useEffect(() => {
    const p: Record<string, Letter> = {};
    const lock: Record<string, boolean> = {};
    for (const q of lesson.quiz) {
      if (q.selected) {
        p[q.id] = q.selected;
        lock[q.id] = true;
      }
    }
    setPicked(p);
    setLocked(lock);
    setLiveProgress(progress);
    setTab(initialTab(lesson));
    setStep(0);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id]);

  // parent-side progress refreshes (e.g. after a reload) stay visible
  useEffect(() => {
    setLiveProgress(progress);
  }, [progress]);

  const loadAttemptHistory = async () => {
    if (!examHistory) return;
    setHistoryLoading(true);
    setHistoryError('');
    try {
      setAttemptHistory(await examHistory());
    } catch (e) {
      setHistoryError((e as Error).message);
    } finally {
      setHistoryLoading(false);
    }
  };

  const quiz: ExamQuestionPayload[] = lesson.quiz ?? [];
  const total = quiz.length;
  const answered = liveProgress.answeredCount;
  const score = liveProgress.correctCount;

  const neighbours = (() => {
    if (!course) return { prev: null, next: null };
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
      const next = await answer(q.id, letter);
      setPicked((p) => ({ ...p, [q.id]: letter }));
      setLocked((c) => ({ ...c, [q.id]: true }));
      setLiveProgress(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyQuestion(null);
    }
  };

  const doMarkRead = async () => {
    if (liveProgress.contentRead || marking) return;
    setMarking(true);
    try {
      setLiveProgress(await markRead());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMarking(false);
    }
  };

  const doReset = async () => {
    if (!window.confirm(t('learn.retryConfirm'))) return;
    try {
      setPicked({});
      setLocked({});
      setLiveProgress(await reset());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const blocks = lesson.blocks ?? [];
  const stepIndex = Math.min(step, Math.max(blocks.length - 1, 0));
  const block = blocks[stepIndex];
  const goTo = (i: number) => setStep(Math.max(0, Math.min(i, blocks.length - 1)));

  const presentSlide = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (slideRef.current) await slideRef.current.requestFullscreen();
    } catch {
      /* full screen refused — inline presentation keeps working */
    }
  };

  // ← / → walk through the blocks while presenting the content
  useEffect(() => {
    if (tab !== 'content' || blocks.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.key === 'ArrowRight') setStep((s) => Math.min(s + 1, blocks.length - 1));
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(s - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, blocks.length]);

  // every slide starts at the top
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step, tab]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <Link to={backHref} className="text-xs text-slate-400 hover:text-white block truncate">
              ← {backLabel ?? course?.title ?? t('learn.allLessons')}
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm font-bold truncate">{lesson.title}</h1>
              {lesson.category && (
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-brand-200 bg-slate-800 border border-slate-700 rounded-full px-2 py-0.5">
                  {lesson.category}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-bold text-brand-200">{liveProgress.percent}%</span>
            <LanguageSwitcher dark />
          </div>
        </div>
        <div className="h-1 bg-slate-800">
          <div className="h-full bg-brand-500 transition-all" style={{ width: `${liveProgress.percent}%` }} />
        </div>

        {/* sub-header: block-by-block stepper while the content is being presented */}
        {tab === 'content' && blocks.length > 0 && (
          <div className="border-t border-slate-800">
            <div className="max-w-3xl mx-auto px-4 py-2 flex items-center gap-3">
              <button
                className="h-7 w-7 shrink-0 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-sm font-bold"
                disabled={stepIndex === 0}
                onClick={() => goTo(stepIndex - 1)}
                aria-label={t('exam.prev')}
              >
                ‹
              </button>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold text-slate-300 truncate">
                  {t('learn.stepOf').replace('{i}', String(stepIndex + 1)).replace('{n}', String(blocks.length))}
                  {block?.heading && <span className="text-slate-500"> · {stripHeading(block.heading)}</span>}
                </p>
                <div className="flex gap-1 mt-1">
                  {blocks.map((b, i) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => goTo(i)}
                      className={`h-1.5 flex-1 rounded-full transition-colors ${
                        i <= stepIndex ? 'bg-brand-500' : 'bg-slate-700 hover:bg-slate-600'
                      }`}
                      aria-label={t('learn.stepOf').replace('{i}', String(i + 1)).replace('{n}', String(blocks.length))}
                    />
                  ))}
                </div>
              </div>
              <button
                className="h-7 w-7 shrink-0 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-sm font-bold"
                disabled={stepIndex >= blocks.length - 1}
                onClick={() => goTo(stepIndex + 1)}
                aria-label={t('exam.next')}
              >
                ›
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5">
        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>
        )}

        <>
          {/* presentation header: cover + title + summary + stats */}
          <section className="card overflow-hidden mb-4">
            <div className="flex gap-4 p-5">
              {lesson.coverPath && (
                <img
                  src={lesson.coverPath}
                  alt=""
                  className="h-28 w-40 shrink-0 object-contain rounded-xl border bg-white hidden sm:block"
                />
              )}
              <div className="min-w-0 flex-1">
                {lesson.category && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                    {lesson.category}
                  </span>
                )}
                <h1 className="text-2xl font-bold text-gray-900 mt-1 leading-tight">{lesson.title}</h1>
                {lesson.summary && <p className="text-sm text-gray-600 mt-1.5">{lesson.summary}</p>}
                <div className="flex flex-wrap gap-2 mt-3">
                  <span className="text-[11px] font-semibold text-gray-500 bg-slate-100 rounded-full px-2.5 py-1">
                    {t('learn.sections').replace('{n}', String(blocks.length))}
                  </span>
                  <span className="text-[11px] font-semibold text-gray-500 bg-slate-100 rounded-full px-2.5 py-1">
                    {t('learn.questions').replace('{n}', String(hasExam ? (examState?.exam.numQuestions ?? 0) : lesson.quiz.length))}
                  </span>
                  <span className="text-[11px] font-semibold text-brand-700 bg-brand-50 rounded-full px-2.5 py-1">
                    {liveProgress.percent}%
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Tabs */}
          <div className="flex flex-wrap gap-2 mb-4">
            {deck && (
              <button
                onClick={() => setTab('slides')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                  tab === 'slides' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {t('learn.tab.slides')}
              </button>
            )}
            <button
              onClick={() => setTab('content')}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                tab === 'content' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
              }`}
            >
              {t('learn.tab.content')}
            </button>
            {hasExam && practice && (
              <button
                onClick={() => setTab('practice')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                  tab === 'practice' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {t('learn.tab.practice')}
              </button>
            )}
            {!hasExam && total > 0 && (
              <button
                onClick={() => setTab('exercise')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                  tab === 'exercise' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {t('learn.tab.exercise')} ({answered}/{total})
              </button>
            )}
            {hasExam && (
              <button
                onClick={() => setTab('exam')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                  tab === 'exam' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {t('learn.tab.exam')}
                {examState?.passed && <span className="ml-1.5">✓</span>}
              </button>
            )}
            {hasExam && examHistory && (
              <button
                onClick={() => {
                  setTab('history');
                  void loadAttemptHistory();
                }}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
                  tab === 'history' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {t('learn.tab.history')}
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

          {/* ---------------- Slides: the whole-lesson deck (when present) ---------------- */}
          {tab === 'slides' && deck && (
            <div>
              <section ref={slideRef} className="card p-5">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                    {t('learn.tab.slides')}
                    {deck.lang !== lang && (
                      <span className="ml-2 normal-case font-semibold text-amber-600 bg-amber-50 rounded-full px-2 py-0.5">
                        {deck.lang}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void presentSlide()}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-brand-300 hover:text-brand-700 transition-colors"
                  >
                    ⛶ {t('learn.present')}
                  </button>
                </div>
                <PresenterView
                  presentationPath={deck.path}
                  presentationPdfPath={deck.pdfPath}
                  resolve={deck.pdfPath ? undefined : deckSlides}
                />
              </section>
              {liveProgress.contentRead ? (
                <div className="card p-4 mt-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-emerald-700">✓ {t('learn.markedRead')}</span>
                </div>
              ) : (
                <div className="card p-4 mt-3 flex items-center justify-between gap-3">
                  <span className="text-xs text-gray-500">{t('learn.progressHint')}</span>
                  <button
                    className="btn-secondary text-sm shrink-0"
                    disabled={marking}
                    onClick={() => void doMarkRead()}
                  >
                    {t('learn.markRead')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ---------------- Practice: free rehearsal of the exam questions ---------------- */}
          {tab === 'practice' && hasExam && practice && <LessonPracticeRunner load={practice} />}

          {/* ---------------- Content: one block per slide ---------------- */}
          {tab === 'content' && (
            <div>
              {blocks.length === 0 ? (
                <div className="card p-8 text-center">
                  <p className="text-sm text-gray-500 mb-4">{t('lesson.noContent')}</p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    {deck && (
                      <button className="btn-primary text-sm" onClick={() => setTab('slides')}>
                        ▶ {t('learn.goToSlides')}
                      </button>
                    )}
                    {hasExam && (
                      <button
                        className={deck ? 'btn-secondary text-sm' : 'btn-primary text-sm'}
                        onClick={() => setTab('exam')}
                      >
                        {t('learn.goToExam')} →
                      </button>
                    )}
                    {!hasExam && !deck && total > 0 && (
                      <button className="btn-primary text-sm" onClick={() => setTab('exercise')}>
                        {t('learn.tab.exercise')} →
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <section ref={slideRef} className="slide-stage">
                    <div key={stepIndex} className="slide-stage-inner card p-5 animate-slide-in">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <Heading
                        text={block.heading}
                        fallback={lesson.title}
                        defaultClassName="text-xl font-bold"
                        className="text-gray-900 flex items-start gap-2 leading-snug"
                      >
                        <span className="text-brand-500 text-sm font-black mt-1.5">{stepIndex + 1}</span>
                      </Heading>
                      <div className="flex items-center gap-2 shrink-0 mt-1.5">
                        <span className="text-xs font-semibold text-gray-400">
                          {stepIndex + 1}/{blocks.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => void presentSlide()}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-brand-300 hover:text-brand-700 transition-colors"
                        >
                          ⛶ {t('learn.present')}
                        </button>
                      </div>
                    </div>

                    {(block.images ?? []).length > 0 && (
                      <div
                        className={`grid gap-3 mb-4 ${
                          (block.images ?? []).length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        {(block.images ?? []).map((im) => (
                          <figure key={im.id} className="min-w-0">
                            <img
                              src={im.path}
                              alt={im.caption ?? ''}
                              className="w-full max-h-80 object-contain rounded-lg border bg-slate-50"
                            />
                            {im.caption && (
                              <figcaption className="text-xs text-center text-gray-500 mt-1.5 leading-snug">
                                {im.caption}
                              </figcaption>
                            )}
                          </figure>
                        ))}
                      </div>
                    )}

                    {block.body && (
                      <RichText text={block.body} className="text-sm text-gray-700 leading-relaxed whitespace-pre-line" />
                    )}
                    <div className="mt-3">
                      <LessonVideo url={block.videoUrl} path={block.videoPath} />
                    </div>
                    <PresenterView
                      presentationPath={block.presentationPath}
                      presentationPdfPath={block.presentationPdfPath}
                      resolve={
                        block.presentationPath && !block.presentationPdfPath && slides
                          ? () => slides(lesson.slug, block.id)
                          : undefined
                      }
                    />
                    {!block.heading && !block.body && !(block.images ?? []).length && !block.videoUrl && !block.videoPath &&
                      !block.presentationPath && (
                        <p className="text-xs text-gray-400">{t('lesson.emptyBlock')} (#{stepIndex + 1})</p>
                      )}
                    </div>
                  </section>

                  {/* walk through the blocks */}
                  <div className="flex items-center justify-between gap-3 mt-4">
                    <button
                      className="btn-secondary text-sm"
                      disabled={stepIndex === 0}
                      onClick={() => goTo(stepIndex - 1)}
                    >
                      ← {t('exam.prev')}
                    </button>
                    {stepIndex < blocks.length - 1 && (
                      <button className="btn-primary text-sm" onClick={() => goTo(stepIndex + 1)}>
                        {t('exam.next')} →
                      </button>
                    )}
                  </div>
                  {blocks.length > 1 && (
                    <p className="text-center text-[11px] text-gray-400 mt-3">⌨ {t('learn.keyboardHint')}</p>
                  )}

                  {/* last block: read it, then carry on */}
                  {stepIndex === blocks.length - 1 && (
                    <div className="card p-4 mt-3 flex items-center justify-between gap-3">
                      {liveProgress.contentRead ? (
                        <span className="text-sm font-semibold text-emerald-700">✓ {t('learn.markedRead')}</span>
                      ) : (
                        <span className="text-xs text-gray-500">{t('learn.progressHint')}</span>
                      )}
                      {!liveProgress.contentRead && (
                        <button
                          className="btn-secondary text-sm shrink-0"
                          disabled={marking}
                          onClick={() => void doMarkRead()}
                        >
                          {t('learn.markRead')}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ---------------- Exercise: all questions on one page ---------------- */}
          {tab === 'exercise' && !hasExam && (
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
                  {lesson.gate?.passed && (
                    <span className="ml-3 font-bold text-emerald-700">
                      ✓ {t('learn.passed').replace('{n}', String(Math.round(lesson.gate.passPercent)))}
                    </span>
                  )}
                </div>
                {answered > 0 && !lesson.gate?.passed && lesson.gate && lesson.gate.maxTrials > 0 && (
                  lesson.gate.attemptsUsed >= lesson.gate.maxTrials ? (
                    <span className="text-xs font-bold text-red-600">{t('learn.attemptsLocked')}</span>
                  ) : (
                    <button className="btn-secondary text-xs" onClick={() => void doReset()}>
                      ↺ {t('learn.retry')} ({lesson.gate.maxTrials - lesson.gate.attemptsUsed}
                      {t('learn.attemptsLeftSuffix')})
                    </button>
                  )
                )}
                {answered > 0 && lesson.gate && lesson.gate.maxTrials === 0 && (
                  <button className="btn-secondary text-xs" onClick={() => void doReset()}>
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

          {/* ---------------- Exam: the graded, timed attempt ---------------- */}
          {tab === 'exam' && hasExam && examState && examStart && examAnswer && examSubmit && (
            <LessonExamRunner
              exam={examState.exam}
              state={examState}
              start={examStart}
              answer={examAnswer}
              submit={examSubmit}
              onFinished={() => {
                void onExamFinished?.();
                void loadAttemptHistory();
              }}
              onContinue={(passed) => {
                // a failed attempt must not jump to the locked next lesson (403)
                if (!passed) {
                  navigate(backHref);
                  return;
                }
                if (onExamContinue) onExamContinue();
                else if (neighbours.next) navigate(lessonHref(neighbours.next.slug));
                else navigate(backHref);
              }}
            />
          )}

          {/* ---------------- Attempt history ---------------- */}
          {tab === 'history' && hasExam && examHistory && (
            <section className="card p-5">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="font-bold text-gray-900">{t('learn.tab.history')}</h2>
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  onClick={() => void loadAttemptHistory()}
                  disabled={historyLoading}
                >
                  {t('common.retry')}
                </button>
              </div>
              {historyLoading && <p className="text-sm text-gray-500">{t('common.loading')}</p>}
              {historyError && (
                <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">
                  {historyError}
                </p>
              )}
              {!historyLoading && !historyError && attemptHistory?.length === 0 && (
                <p className="text-sm text-gray-500">{t('learn.history.empty')}</p>
              )}
              {!historyLoading && !historyError && attemptHistory && attemptHistory.length > 0 && (
                <ol className="space-y-3">
                  {attemptHistory.map((attempt) => {
                    const attemptDate = attempt.result?.awardedAt ?? attempt.createdAt;
                    const status = attempt.result
                      ? attempt.result.passed
                        ? t('exam.result.pass')
                        : t('exam.result.fail')
                      : attempt.status === 'STARTED'
                        ? t('learn.history.inProgress')
                        : t('learn.history.noResult');
                    return (
                      <li
                        key={attempt.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-4"
                      >
                        <div>
                          <div className="font-semibold text-gray-900">
                            {t('learn.history.attempt').replace('{n}', String(attempt.attempt))}
                          </div>
                          <time dateTime={attemptDate} className="text-xs text-gray-500">
                            {new Date(attemptDate).toLocaleString()}
                          </time>
                        </div>
                        <div className="flex items-center gap-3">
                          {attempt.result && (
                            <div className="text-right">
                              <div className="font-bold text-gray-900">
                                {t('exam.result.score')}: {Math.round(attempt.result.scorePercent)}%
                              </div>
                              <div className="text-xs text-gray-500">
                                {t('exam.result.correct')}: {attempt.result.correctCount}/{attempt.result.totalQuestions}
                              </div>
                            </div>
                          )}
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                              attempt.result?.passed
                                ? 'bg-emerald-50 text-emerald-700'
                                : attempt.result
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {status}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          )}

          {/* ---------------- Progress ---------------- */}
          {tab === 'progress' && (
            <div className="space-y-4">
              <div className="card p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-semibold text-gray-700">{t('learn.overall')}</span>
                  <span className="text-2xl font-black text-brand-700">{liveProgress.percent}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
                  <div className="h-full bg-brand-600 rounded-full" style={{ width: `${liveProgress.percent}%` }} />
                </div>
                <p className="text-xs text-gray-400 mt-2">{t('learn.progressHint')}</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="card p-4 text-center">
                  <div className="text-xl font-black text-gray-900">
                    {liveProgress.contentRead ? '✓' : '—'}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                    {t('learn.markRead')}
                  </div>
                </div>
                {hasExam && examState ? (
                  <>
                    <div className="card p-4 text-center">
                      <div className={`text-xl font-black ${examState.passed ? 'text-emerald-600' : 'text-gray-900'}`}>
                        {examState.passed ? '✓' : examState.bestPercent !== null ? `${Math.round(examState.bestPercent)}%` : '—'}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                        {t('learn.tab.exam')}
                      </div>
                    </div>
                    <div className="card p-4 text-center">
                      <div className="text-xl font-black text-gray-900">
                        {examState.maxTrials > 0
                          ? `${examState.attemptsUsed}/${examState.maxTrials}`
                          : examState.attemptsUsed}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                        {t('learn.attempts')}
                      </div>
                    </div>
                    <div className="card p-4 text-center">
                      <div className="text-xl font-black text-brand-700">{Math.round(examState.passPercent)}%</div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                        {t('learn.exam.passMark')}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="card p-4 text-center">
                      <div className="text-xl font-black text-gray-900">
                        {answered}/{total}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                        {t('learn.tab.exercise')}
                      </div>
                    </div>
                    <div className="card p-4 text-center">
                      <div className="text-xl font-black text-emerald-600">
                        {liveProgress.bestPercent !== null ? `${Math.round(liveProgress.bestPercent)}%` : '—'}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                        {t('learn.best')}
                      </div>
                    </div>
                    <div className="card p-4 text-center">
                      <div className="text-xl font-black text-gray-900">{liveProgress.quizAttempts}</div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mt-1">
                        {t('learn.attempts')}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {answered > 0 && (
                <div className="card p-4 text-sm text-gray-600">
                  {t('learn.exerciseScore').replace('{correct}', String(score)).replace('{total}', String(total))}
                  {liveProgress.lastPercent !== null && (
                    <span className="ml-2 text-gray-400">
                      · {t('learn.last')}: {Math.round(liveProgress.lastPercent)}%
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Prev / next lesson — under sequential unlock the next lesson stays
              closed until this one is passed, so the link says so instead of
              leading into a 403. */}
          <div className="flex items-center justify-between gap-3 mt-6 mb-4">
            {neighbours.prev ? (
              <Link to={lessonHref(neighbours.prev.slug)} className="btn-secondary text-sm">
                ← {neighbours.prev.title}
              </Link>
            ) : (
              <Link to={backHref} className="btn-ghost text-sm">
                ← {backLabel ?? t('learn.allLessons')}
              </Link>
            )}
            {neighbours.next &&
              (lesson.gate?.course?.sequentialUnlock && !lesson.gate.passed ? (
                <button
                  type="button"
                  className="btn-secondary !border-amber-300 !bg-amber-50 !text-amber-800 text-sm text-right max-w-[65%]"
                  onClick={() => setTab(hasExam ? 'exam' : total > 0 ? 'exercise' : 'content')}
                >
                  🔒{' '}
                  {hasExam
                    ? t('learn.nextLockedExam').replace('{title}', neighbours.next.title)
                    : t('learn.nextLockedQuiz').replace('{title}', neighbours.next.title)}
                </button>
              ) : (
                <Link to={lessonHref(neighbours.next.slug)} className="btn-primary text-sm">
                  {neighbours.next.title} →
                </Link>
              ))}
          </div>
        </>
      </main>
    </div>
  );
}

/** Pick the student's language out of a localized payload, with fallbacks. */
function txt(value: { en: string; fr: string; ki: string } | undefined, lang: string): string {
  if (!value) return '';
  return value[lang as 'en' | 'fr' | 'ki'] || value.en || value.fr || value.ki;
}
