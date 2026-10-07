import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { dictionaries, type LangCode } from '../i18n';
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
  const navigate = useNavigate();
  const location = useLocation();

  // The exam language is scoped to this attempt (survives refresh) rather than
  // the app-wide locale, so switching question language never leaks elsewhere.
  const [examLang, setExamLang] = useState<LangCode>(() => {
    const saved = sessionStorage.getItem('provisiona.session.lang');
    return saved === 'ki' || saved === 'fr' || saved === 'en' ? saved : 'en';
  });
  const t = (key: string) => dictionaries[examLang][key] ?? dictionaries.en[key] ?? key;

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
    // fresh attempt: start the exam in the candidate's preferred language
    if (initial.candidate?.preferredLang) setExamLang(initial.candidate.preferredLang.toLowerCase() as LangCode);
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

  // Persist the chosen exam language alongside the session
  useEffect(() => {
    sessionStorage.setItem('provisiona.session.lang', examLang);
  }, [examLang]);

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
      sessionStorage.removeItem('provisiona.session.lang');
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

  const txt = (lt: { en: string; fr: string; ki: string }) => lt[examLang] || lt.en || '';

  if (!token) {
    return (
      <Center>
        <p className="text-red-600">Not authenticated. <a href="/pc" className="underline">Go to login</a></p>
      </Center>
    );
  }

  if (result) return <ResultView result={result} passPercent={payload?.exam.passPercent ?? 80} t={t} onDone={() => navigate('/pc')} />;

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
      {/* Formal header */}
      <header className="bg-slate-900 text-white shadow sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-white/10 border border-white/25 flex items-center justify-center font-black text-sm shrink-0">RNP</div>
            <div className="min-w-0 hidden sm:block">
              <p className="font-bold text-sm leading-tight truncate">{t('app.title')}</p>
              <p className="text-[11px] text-white/60 uppercase tracking-widest">{t('exam.title')}</p>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-3 min-w-0">
            {payload.candidate.photoPath ? (
              <img src={payload.candidate.photoPath} alt="" className="h-9 w-9 rounded-full object-cover border border-white/30" />
            ) : (
              <div className="h-9 w-9 rounded-full bg-white/15 flex items-center justify-center text-xs font-bold">
                {payload.candidate.firstName[0]}{payload.candidate.lastName[0]}
              </div>
            )}
            <div className="text-right min-w-0">
              <p className="text-sm font-semibold truncate">
                {payload.candidate.firstName} {payload.candidate.middleName ? payload.candidate.middleName + ' ' : ''}{payload.candidate.lastName}
              </p>
              <p className="text-[11px] text-white/60 truncate">{localStorage.getItem('pcCode') ?? ''} · {payload.candidate.nationalId}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className={`rounded-lg px-3 py-1 text-center ${lowTime ? 'bg-red-500 text-white animate-pulse' : 'bg-white/10'}`}>
              <div className="text-[10px] text-white/60 uppercase tracking-wider leading-none">{t('exam.timeLeft')}</div>
              <div className="font-mono text-lg font-bold leading-tight">{mm}:{ss}</div>
            </div>
            <button
              className="px-4 py-2 rounded-lg text-sm font-bold bg-brand-600 hover:bg-brand-500 text-white transition-colors"
              onClick={() => { if (window.confirm(`${t('exam.submitConfirm')}${orderedQuestions.length - answerCount ? `\n${orderedQuestions.length - answerCount} ${t('exam.notAnswered')}.` : ''}`)) void submitNow(); }}
              disabled={submitting}
            >
              {t('exam.submit')}
            </button>
          </div>
        </div>

        {/* Language + progress */}
        <div className="border-t border-white/10 bg-white/5">
          <div className="max-w-6xl mx-auto px-4 py-2 flex items-center justify-between gap-3 flex-wrap">
            <div className="text-xs text-white/80">
              {t('exam.answered')}: <b className="text-emerald-400">{answerCount}</b>/{orderedQuestions.length} · {t('exam.notAnswered')}: <b className="text-amber-400">{orderedQuestions.length - answerCount}</b>
              <div className="w-56 max-w-[40vw] h-1.5 bg-white/15 rounded-full overflow-hidden mt-1.5">
                <div className="h-full bg-emerald-400 rounded-full transition-all" style={{ width: `${(answerCount / orderedQuestions.length) * 100}%` }} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-white/80">
              {t('review.language')}
              <select
                value={examLang.toUpperCase()}
                onChange={(e) => setExamLang(e.target.value.toLowerCase() as LangCode)}
                className="rounded-lg bg-slate-800 border border-white/20 text-white text-sm px-2.5 py-1.5 focus:outline-none"
              >
                <option value="KI">Kinyarwanda</option>
                <option value="EN">English</option>
                <option value="FR">Français</option>
              </select>
            </label>
          </div>
        </div>
      </header>

      <div className="flex flex-1 gap-4 p-4 max-w-6xl w-full mx-auto">
        {/* Main question area */}
        <main className="flex-1 min-w-0">
          <div className="card p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-brand-700 bg-brand-50 rounded-full px-3 py-1">
                {t('exam.question')} {current + 1} {t('exam.of')} {orderedQuestions.length}
              </span>
              <span className="text-xs font-mono text-gray-400">№ {q.number}</span>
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
                const optImage = q.optionImages?.[l] ?? null;
                if (!text && !optImage) return null;
                const selected = answers[q.id] === l;
                return (
                  <button
                    key={l}
                    onClick={() => void choose(q.id, l)}
                    className={`w-full text-left flex items-center gap-3 rounded-xl border-2 px-4 py-3 transition-all ${
                      selected ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-200' : 'border-gray-200 bg-white hover:border-brand-300 hover:bg-brand-50/40'
                    }`}
                  >
                    <span className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center font-bold text-sm ${selected ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                      {l}
                    </span>
                    {optImage && (
                      <img
                        src={optImage}
                        alt=""
                        className="h-10 w-12 shrink-0 object-contain border rounded bg-slate-50"
                        onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')}
                      />
                    )}
                    {text && <span className="text-sm sm:text-base text-gray-800">{text}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Nav + submit footer */}
          <div className="card p-3 mt-4 flex items-center justify-between gap-3">
            <button className="btn-secondary" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
              ← {t('exam.prev')}
            </button>
            <div className="text-xs text-gray-500 hidden sm:block">
              {t('exam.question')} {current + 1} {t('exam.of')} {orderedQuestions.length}
            </div>
            <div className="flex items-center gap-2">
              <button className="btn-primary" disabled={current >= orderedQuestions.length - 1} onClick={() => setCurrent((c) => c + 1)}>
                {t('exam.next')} →
              </button>
              <button
                className="btn-danger"
                disabled={submitting}
                onClick={() => { if (window.confirm(`${t('exam.submitConfirm')}${orderedQuestions.length - answerCount ? `\n${orderedQuestions.length - answerCount} ${t('exam.notAnswered')}.` : ''}`)) void submitNow(); }}
              >
                {t('exam.submit')}
              </button>
            </div>
          </div>
        </main>

        {/* Question grid sidebar */}
        <aside className="hidden lg:block w-60 shrink-0">
          <div className="card p-4 sticky top-36">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">{t('exam.question')}s</p>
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
            <div className="mt-4 pt-3 border-t border-gray-100 text-[11px] text-gray-500 space-y-1">
              <p><span className="inline-block h-2.5 w-2.5 rounded bg-emerald-500 mr-1.5" />{t('exam.answered')}</p>
              <p><span className="inline-block h-2.5 w-2.5 rounded bg-gray-300 mr-1.5" />{t('exam.notAnswered')}</p>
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

function ResultView({ result, passPercent, onDone, t }: { result: ResultPayload; passPercent: number; onDone: () => void; t: (key: string) => string }) {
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