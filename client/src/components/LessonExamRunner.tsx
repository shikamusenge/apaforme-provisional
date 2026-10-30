import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { LessonExamAttempt, LessonExamMeta, LessonExamResult, LessonExamState } from '../api/types';

const LETTERS = ['A', 'B', 'C', 'D'] as const;
type Letter = (typeof LETTERS)[number];

type Phase = 'idle' | 'running' | 'done' | 'locked';

export interface LessonExamRunnerProps {
  exam: LessonExamMeta;
  state: LessonExamState;
  start: () => Promise<LessonExamAttempt>;
  answer: (sessionId: string, questionId: string, letter: Letter | null, timeRemaining: number) => Promise<void>;
  submit: (sessionId: string) => Promise<LessonExamResult>;
  /** An attempt just finished: the parent reloads the lesson so the gate updates. */
  onFinished?: (passed: boolean) => void;
  /** "Continue" on a passed result: go to the next lesson (or back to the course). */
  onContinue?: (passed: boolean) => void;
}

/**
 * The graded, timed exam of one lesson, shown in the lesson's Exam tab. Same
 * rules as the station exams (countdown, one pick per question, graded at
 * submit), but it runs inline so the student never leaves the lesson. Passing
 * is what unlocks the next lesson.
 */
export default function LessonExamRunner({
  exam,
  state,
  start,
  answer,
  submit,
  onFinished,
  onContinue,
}: LessonExamRunnerProps) {
  const { t, lang } = useI18n();

  const [phase, setPhase] = useState<Phase>(() =>
    state.passed ? 'done' : state.inProgressSessionId ? 'running' : state.canAttempt ? 'idle' : 'locked',
  );
  const [attempt, setAttempt] = useState<LessonExamAttempt | null>(null);
  const [result, setResult] = useState<LessonExamResult | null>(null);
  const [answers, setAnswers] = useState<Record<string, Letter>>({});
  const [current, setCurrent] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const submittingRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const payload = await start();
      const map: Record<string, Letter> = {};
      for (const q of payload.questions) if (q.selected) map[q.id] = q.selected;
      setAttempt(payload);
      setAnswers(map);
      sessionIdRef.current = payload.session.id;
      setTimeLeft(payload.session.timeRemaining ?? payload.exam.timerMinutes * 60);
      setCurrent(0);
      setResult(null);
      setPhase('running');
    } catch (e) {
      setError((e as Error).message);
      setPhase((p) => (p === 'running' ? p : 'idle'));
    } finally {
      setBusy(false);
    }
  }, [start]);

  // Re-sync when the parent hands over fresh standing (after a reload / submit)
  useEffect(() => {
    if (phase === 'running') return;
    setPhase(state.passed ? 'done' : state.inProgressSessionId ? 'running' : state.canAttempt ? 'idle' : 'locked');
  }, [state.passed, state.canAttempt, state.inProgressSessionId, phase]);

  const finish = useCallback(
    async (sessionId: string) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setBusy(true);
      try {
        const graded = await submit(sessionId);
        setResult(graded);
        setPhase('done');
        onFinished?.(graded.passed);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        submittingRef.current = false;
        setBusy(false);
      }
    },
    [submit, onFinished],
  );

  // The countdown; the server clock is authoritative (an overdue attempt is
  // graded on the next call anyway).
  useEffect(() => {
    if (phase !== 'running' || !attempt) return;
    const iv = setInterval(() => {
      setTimeLeft((s) => {
        if (s <= 1) {
          clearInterval(iv);
          if (sessionIdRef.current) void finish(sessionIdRef.current);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [phase, attempt, finish]);

  const choose = (questionId: string, letter: Letter) => {
    if (phase !== 'running' || busy) return;
    setAnswers((prev) => ({ ...prev, [questionId]: letter }));
    if (!sessionIdRef.current) return;
    answer(sessionIdRef.current, questionId, letter, timeLeft).catch((e: Error) => {
      // an expired attempt can no longer take answers — grade it right away
      if (/time is up|not in progress/i.test(e.message) && sessionIdRef.current) void finish(sessionIdRef.current);
    });
  };

  const confirmSubmit = () => {
    const total = attempt?.questions.length ?? 0;
    const answeredCount = Object.keys(answersRef.current).length;
    const extra = total - answeredCount > 0 ? `\n${total - answeredCount} ${t('exam.notAnswered')}.` : '';
    if (!window.confirm(`${t('learn.exam.submitConfirm')}${extra}`)) return;
    if (sessionIdRef.current) void finish(sessionIdRef.current);
  };

  const mm = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const ss = String(timeLeft % 60).padStart(2, '0');
  const lowTime = timeLeft <= 60;
  const attemptsLeft = state.maxTrials > 0 ? Math.max(state.maxTrials - state.attemptsUsed, 0) : Infinity;
  const canRetry = !state.passed && attemptsLeft > 0;
  const txt = (value: { en: string; fr: string; ki: string } | undefined) =>
    value ? value[lang as 'en' | 'fr' | 'ki'] || value.en || value.fr || value.ki : '';

  // ---------------- result ----------------
  if (phase === 'done' && (result || state.passed)) {
    const passed = result?.passed ?? true;
    const score = result?.scorePercent ?? (state.bestPercent ?? 100);
    return (
      <div className="card overflow-hidden">
        <div className={`p-6 text-center text-white ${passed ? 'bg-emerald-600' : 'bg-red-600'}`}>
          <div className="text-5xl font-black">{Math.round(score)}%</div>
          <div className="text-lg font-bold tracking-wide mt-1">
            {passed ? t('learn.exam.passed') : t('learn.exam.failed')}
          </div>
          <div className="text-xs opacity-90 mt-1">
            {t('learn.exam.passMark')}: {Math.round(exam.passPercent)}%
          </div>
        </div>
        {result && (
          <div className="p-5 grid grid-cols-3 gap-3 text-center">
            <div>
              <div className="text-xl font-bold text-emerald-600">{result.correctCount}</div>
              <div className="text-[11px] text-gray-500">{t('exam.result.correct')}</div>
            </div>
            <div>
              <div className="text-xl font-bold text-red-600">{result.wrongCount}</div>
              <div className="text-[11px] text-gray-500">{t('exam.result.wrong')}</div>
            </div>
            <div>
              <div className="text-xl font-bold text-gray-400">{result.unansweredCount}</div>
              <div className="text-[11px] text-gray-500">{t('exam.result.unanswered')}</div>
            </div>
          </div>
        )}
        <div className="px-5 pb-5 flex items-center justify-between gap-3">
          <button className="btn-primary text-sm" onClick={() => onContinue?.(passed)}>
            {t('learn.exam.continue')} →
          </button>
          {canRetry && (
            <button className="btn-secondary text-sm" disabled={busy} onClick={() => void load()}>
              ↺ {t('learn.exam.again')}
              {state.maxTrials > 0 ? ` (${attemptsLeft})` : ''}
            </button>
          )}
        </div>
      </div>
    );
  }

  // ---------------- locked / nothing to show ----------------
  if (phase === 'locked') {
    return (
      <div className="card p-5 text-center">
        <div className="text-3xl mb-2">🔒</div>
        <p className="text-sm text-gray-600">{t('learn.exam.locked')}</p>
        {state.bestPercent !== null && (
          <p className="text-xs text-gray-400 mt-2">
            {t('learn.best')}: {Math.round(state.bestPercent)}%
          </p>
        )}
      </div>
    );
  }

  // ---------------- intro ----------------
  if (phase === 'idle') {
    return (
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900">{exam.title}</h2>
            <p className="text-sm text-gray-600 mt-1">{t('learn.exam.subtitle')}</p>
          </div>
          <span className="text-[11px] font-bold uppercase tracking-wide text-brand-700 bg-brand-50 rounded-full px-2.5 py-1 shrink-0">
            {t('learn.tab.exam')}
          </span>
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <span className="text-[11px] font-semibold text-gray-500 bg-slate-100 rounded-full px-2.5 py-1">
            {t('learn.exam.questions').replace('{n}', String(exam.numQuestions))}
          </span>
          <span className="text-[11px] font-semibold text-gray-500 bg-slate-100 rounded-full px-2.5 py-1">
            {t('learn.exam.timer')}: {exam.timerMinutes} min
          </span>
          <span className="text-[11px] font-semibold text-brand-700 bg-brand-50 rounded-full px-2.5 py-1">
            {t('learn.exam.passMark')}: {Math.round(exam.passPercent)}%
          </span>
          {state.maxTrials > 0 && (
            <span className="text-[11px] font-semibold text-gray-500 bg-slate-100 rounded-full px-2.5 py-1">
              {t('learn.attemptsLeft').replace('{n}', String(attemptsLeft))}
            </span>
          )}
        </div>
        {error && (
          <div className="mt-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>
        )}
        <button className="btn-primary mt-4 py-2.5" disabled={busy} onClick={() => void load()}>
          {busy ? `${t('common.loading')}…` : t('learn.exam.start')}
        </button>
      </div>
    );
  }

  // ---------------- running ----------------
  const questions = attempt?.questions ?? [];
  const q = questions[Math.min(current, Math.max(questions.length - 1, 0))];
  const answeredCount = Object.keys(answers).length;

  return (
    <div>
      <div className="card p-3 mb-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="text-sm text-gray-600">
          <span className="font-bold text-gray-900">
            {t('exam.question')} {Math.min(current + 1, questions.length)} {t('exam.of')} {questions.length}
          </span>
          <span className="ml-3 text-xs text-gray-500">
            {t('exam.answered')}: <b className="text-emerald-600">{answeredCount}</b>/{questions.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div
            className={`rounded-lg px-3 py-1 text-center ${lowTime ? 'bg-red-500 text-white animate-pulse' : 'bg-slate-100'}`}
          >
            <div className="text-[10px] uppercase tracking-wider leading-none text-gray-500">
              {t('exam.timeLeft')}
            </div>
            <div className="font-mono text-base font-bold leading-tight">
              {mm}:{ss}
            </div>
          </div>
          <button className="btn-danger text-sm" disabled={busy} onClick={confirmSubmit}>
            {t('exam.submit')}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>
      )}

      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-bold text-brand-700 bg-brand-50 rounded-full px-3 py-1">
            {t('exam.question')} {Math.min(current + 1, questions.length)} {t('exam.of')} {questions.length}
          </span>
          <span className="text-xs font-mono text-gray-400">№ {q?.number}</span>
        </div>

        {q?.imagePath && (
          <div className="mb-4 bg-slate-50 border rounded-xl p-3 flex justify-center">
            <img src={q.imagePath} alt="" className="max-h-56 object-contain" />
          </div>
        )}
        <h3 className="text-base font-semibold text-gray-900 mb-4 leading-snug">{txt(q?.text)}</h3>

        <div className="space-y-2">
          {LETTERS.map((l) => {
            const text = txt(q?.options[l]);
            const optImage = q?.optionImages?.[l] ?? null;
            if (!text && !optImage) return null;
            const selected = answers[q.id] === l;
            return (
              <button
                key={l}
                onClick={() => choose(q.id, l)}
                className={`w-full text-left flex items-center gap-3 rounded-xl border-2 px-4 py-2.5 transition-all ${
                  selected
                    ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-200'
                    : 'border-gray-200 bg-white hover:border-brand-300 hover:bg-brand-50/40'
                }`}
              >
                <span
                  className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center font-bold text-sm ${
                    selected ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {l}
                </span>
                {optImage && (
                  <img src={optImage} alt="" className="h-9 w-11 shrink-0 object-contain border rounded bg-slate-50" />
                )}
                {text && <span className="text-sm text-gray-800">{text}</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card p-3 mt-4 flex items-center justify-between gap-3">
        <button className="btn-secondary text-sm" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
          ← {t('exam.prev')}
        </button>
        {current >= questions.length - 1 ? (
          <button className="btn-danger text-sm" disabled={busy} onClick={confirmSubmit}>
            {t('exam.submit')}
          </button>
        ) : (
          <button className="btn-primary text-sm" onClick={() => setCurrent((c) => c + 1)}>
            {t('exam.next')} →
          </button>
        )}
      </div>
    </div>
  );
}
