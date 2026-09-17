import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n, type LangCode } from '../i18n';
import type { SessionPayload } from '../api/types';

interface ResultPayload {
  id: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  scorePercent: number;
  passed: boolean;
}

const LETTERS = ['A', 'B', 'C', 'D'] as const;

export default function PCExam() {
  const { lang, switchLang, t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const token = localStorage.getItem('pcToken');
  const initial = (location.state as { payload?: SessionPayload } | null)?.payload;

  const [payload, setPayload] = useState<SessionPayload | null>(initial ?? null);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [result, setResult] = useState<ResultPayload | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const payloadRef = useRef(payload);
  payloadRef.current = payload;

  // Build the initial answer map and time from the payload
  useEffect(() => {
    if (!initial) return;
    const map: Record<string, string> = {};
    for (const q of initial.questions) if (q.selected) map[q.id] = q.selected;
    setAnswers(map);
    setTimeLeft(initial.session.timeRemaining ?? initial.exam.timerMinutes * 60);
    setPayload(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Try to resume if we landed here without a payload
  useEffect(() => {
    if (payload || !token) return;
    const stored = sessionStorage.getItem('provisiona.session');
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as SessionPayload;
        setPayload(parsed);
        const map: Record<string, string> = {};
        for (const q of parsed.questions) if (q.selected) map[q.id] = q.selected;
        setAnswers(map);
        setTimeLeft(parsed.session.timeRemaining ?? parsed.exam.timerMinutes * 60);
      } catch {
        /* ignore */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist session for refresh resilience
  useEffect(() => {
    if (payload) sessionStorage.setItem('provisiona.session', JSON.stringify(payload));
  }, [payload]);

  // Countdown
  useEffect(() => {
    if (timeLeft === null) return;
    const iv = setInterval(() => {
      setTimeLeft((s) => {
        if (s === null) return s;
        if (s <= 1) {
          clearInterval(iv);
          void submitNow();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft !== null]);

  const submitNow = useCallback(async () => {
    if (!token || !payloadRef.current || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.pcSubmit(token, payloadRef.current.session.id);
      setResult(res.result as ResultPayload);
      sessionStorage.removeItem('provisiona.session');
    } catch (e) {
      setError((e as Error).message);
      setSubmitting(false);
    }
  }, [submitting, token]);

  const choose = async (questionId: string, letter: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: letter }));
    if (token && payload) {
      void api.pcAnswer(token, payload.session.id, questionId, letter, timeLeft ?? 0).catch(() => {});
    }
  };

  const orderedQuestions = useMemo(() => {
    if (!payload) return [];
    const list = [...payload.questions];
    // no client-side option shuffle here; the server keys are already scrambled
    return list;
  }, [payload]);

  const langKey = lang.toUpperCase() as 'EN' | 'FR' | 'KI';
  const txt = (lt: { en: string; fr: string; ki: string }) => lt[langKey as 'en' | 'fr' | 'ki'] || lt.en || '';

  if (!token) {
    return (
      <Center>
        <p className="text-red-600">Not authenticated. <a href="/" className="underline">Go to login</a></p>
      </Center>
    );
  }

  if (result) return <ResultView result={result} passPercent={payload?.exam.passPercent ?? 80} onDone={() => navigate('/pc')} />;

  if (!payload || orderedQuestions.length === 0) {
    return <Center><p className="text-gray-500">{t('common.loading')}…</p></Center>;
  }

  const q = orderedQuestions[Math.min(current, orderedQuestions.length - 1)];
  const answerCount = Object.keys(answers).length;
  const mm = String(Math.floor((timeLeft ?? 0) / 60)).padStart(2, '0');
  const ss = String((timeLeft ?? 0) % 60).padStart(2, '0');
  const lowTime = (timeLeft ?? 0) <= 60;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top bar */}
      <header className="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between gap-4 sticky top-0 z-10">
        <div className="flex items-center gap-4 min-w-0">
          <div className="hidden sm:block text-xs text-gray-500">
            <p className="font-bold text-gray-800">
              {payload.candidate.firstName} {payload.candidate.lastName}
            </p>
            <p>{payload.exam.title}</p>
          </div>
          <div className={`px-3 py-1.5 rounded-lg font-mono text-lg font-bold ${lowTime ? 'bg-red-100 text-red-700 animate-pulse' : 'bg-slate-100 text-slate-700'}`}>
            {mm}:{ss}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={lang.toUpperCase()}
            onChange={(e) => switchLang((e.target.value.toLowerCase()) as LangCode)}
            className="input !w-auto !py-1.5 text-sm"
          >
            <option value="KI">Kinyarwanda</option>
            <option value="EN">English</option>
            <option value="FR">Français</option>
          </select>
          <button className="btn-danger" onClick={() => { if (window.confirm(t('exam.submitConfirm'))) void submitNow(); }} disabled={submitting}>
            {t('exam.submit')}
          </button>
        </div>
      </header>

      {/* Progress strip */}
      <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center gap-3 flex-wrap">
        <div className="text-xs text-gray-600">
          {t('exam.answered')}: <b className="text-emerald-600">{answerCount}</b>/{orderedQuestions.length} · {t('exam.notAnswered')}: <b className="text-amber-600">{orderedQuestions.length - answerCount}</b>
        </div>
        <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden min-w-[80px]">
          <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${(answerCount / orderedQuestions.length) * 100}%` }} />
        </div>
      </div>

      <div className="flex flex-1 gap-4 p-4 max-w-6xl w-full mx-auto">
        {/* Main question area */}
        <main className="flex-1 min-w-0">
          <div className="card p-5 sm:p-6">
            <div className="flex items-start justify-between mb-4">
              <span className="text-xs font-bold text-brand-700 bg-brand-50 rounded-full px-3 py-1">
                {t('exam.question')} {q.number} {t('exam.of')} {orderedQuestions.length}
              </span>
              {q.imagePath && <span className="text-[10px] uppercase tracking-wider text-gray-400">🖼</span>}
            </div>

            {q.imagePath && (
              <div className="mb-5 bg-slate-50 border rounded-xl p-3 flex justify-center">
                <img src={q.imagePath} alt="" className="max-h-64 object-contain" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />
              </div>
            )}

            <h2 className="text-lg sm:text-xl font-semibold text-gray-900 mb-5 leading-snug">{txt(q.text)}</h2>

            <div className="space-y-3">
              {LETTERS.map((l) => {
                const text = txt(q.options[l]);
                if (!text) return null;
                const selected = answers[q.id] === l;
                return (
                  <button
                    key={l}
                    onClick={() => void choose(q.id, l)}
                    className={`w-full text-left flex items-start gap-3 rounded-xl border-2 px-4 py-3 transition-all ${
                      selected ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-200' : 'border-gray-200 bg-white hover:border-brand-300 hover:bg-brand-50/40'
                    }`}
                  >
                    <span className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center font-bold text-sm ${selected ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                      {l}
                    </span>
                    <span className="text-sm sm:text-base text-gray-800">{text}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Nav buttons */}
          <div className="flex justify-between mt-4">
            <button className="btn-secondary" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
              ← {t('exam.prev')}
            </button>
            <button className="btn-primary" disabled={current >= orderedQuestions.length - 1} onClick={() => setCurrent((c) => c + 1)}>
              {t('exam.next')} →
            </button>
          </div>
        </main>

        {/* Question grid sidebar */}
        <aside className="hidden md:block w-56 shrink-0">
          <div className="card p-4">
            <div className="grid grid-cols-5 gap-2">
              {orderedQuestions.map((qq, i) => {
                const answered = !!answers[qq.id];
                const isCurrent = i === current;
                return (
                  <button
                    key={qq.id}
                    onClick={() => setCurrent(i)}
                    className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center transition-all ${
                      isCurrent
                        ? 'ring-2 ring-brand-600 bg-brand-600 text-white'
                        : answered
                          ? 'bg-emerald-500 text-white'
                          : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                    }`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {error && <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-red-600 text-white text-sm px-4 py-2 rounded-lg shadow-lg">{error}</div>}
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen flex items-center justify-center bg-slate-100">{children}</div>;
}

function ResultView({ result, passPercent, onDone }: { result: ResultPayload; passPercent: number; onDone: () => void }) {
  const { t } = useI18n();
  const pass = result.passed;
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
      <div className="card w-full max-w-md overflow-hidden">
        <div className={`p-8 text-center text-white ${pass ? 'bg-emerald-600' : 'bg-red-600'}`}>
          <div className="text-7xl font-black mb-2">{Math.round(result.scorePercent)}%</div>
          <div className="text-2xl font-bold tracking-widest">{pass ? t('exam.result.pass') : t('exam.result.fail')}</div>
          <div className="text-sm opacity-90 mt-1">{t('exam.result.passMark')}: {passPercent}%</div>
        </div>
        <div className="p-6 grid grid-cols-3 gap-3 text-center">
          <div><div className="text-2xl font-bold text-emerald-600">{result.correctCount}</div><div className="text-xs text-gray-500">{t('exam.result.correct')}</div></div>
          <div><div className="text-2xl font-bold text-red-600">{result.wrongCount}</div><div className="text-xs text-gray-500">{t('exam.result.wrong')}</div></div>
          <div><div className="text-2xl font-bold text-gray-400">{result.unansweredCount}</div><div className="text-xs text-gray-500">{t('exam.result.unanswered')}</div></div>
        </div>
        <div className="p-4 pt-0">
          <button className="btn-primary w-full py-3" onClick={onDone}>{t('exam.result.done')}</button>
        </div>
      </div>
    </div>
  );
}