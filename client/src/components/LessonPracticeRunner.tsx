import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { LessonPracticePayload, LessonPracticeQuestion } from '../api/types';

const LETTERS = ['A', 'B', 'C', 'D'] as const;
type Letter = (typeof LETTERS)[number];

export interface LessonPracticeRunnerProps {
  /** Loads the exam's questions for practice (no session, no attempt spent). */
  load: () => Promise<LessonPracticePayload>;
}

/**
 * Free, untimed rehearsal of one lesson's exam questions: same set as the
 * graded attempt (answers included), instant ✓/✗ feedback, unlimited retries.
 * Nothing is recorded server-side — practice never consumes an attempt.
 */
export default function LessonPracticeRunner({ load }: LessonPracticeRunnerProps) {
  const { t, lang } = useI18n();

  const [data, setData] = useState<LessonPracticePayload | null>(null);
  /** letter picked per question — graded instantly, then locked */
  const [picked, setPicked] = useState<Record<string, Letter>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // the parent passes an inline closure — keep it in a ref so a rerender
  // never refetches the practice set
  const loadRef = useRef(load);
  loadRef.current = load;

  const fetchPractice = useCallback(async () => {
    setLoading(true);
    setError('');
    setPicked({});
    try {
      setData(await loadRef.current());
    } catch (e) {
      setError((e as Error).message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPractice();
  }, [fetchPractice]);

  const txt = (value: { en: string; fr: string; ki: string } | undefined) =>
    value ? value[lang as 'en' | 'fr' | 'ki'] || value.en || value.fr || value.ki : '';

  const questions: LessonPracticeQuestion[] = data?.questions ?? [];
  const answered = Object.keys(picked).length;
  const correct = questions.filter((q) => picked[q.id] && picked[q.id] === q.correctLetter).length;

  if (loading) {
    return <div className="card p-8 text-center text-sm text-gray-500">{t('common.loading')}…</div>;
  }

  if (error) {
    return (
      <div className="card p-5">
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 mb-3">{error}</div>
        <button className="btn-secondary text-sm" onClick={() => void fetchPractice()}>
          {t('common.retry')}
        </button>
      </div>
    );
  }

  if (questions.length === 0) {
    return <div className="card p-8 text-center text-sm text-gray-500">{t('learn.practice.empty')}</div>;
  }

  return (
    <div>
      {/* header: score + "nothing is recorded" + retry */}
      <div className="card p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-gray-600">
          <span className="font-bold text-gray-900">
            {t('learn.practice.score')
              .replace('{correct}', String(correct))
              .replace('{total}', String(questions.length))}
          </span>
          <span className="ml-3 text-xs text-gray-400">{answered}/{questions.length}</span>
          <p className="text-[11px] text-amber-600 font-semibold mt-1">{t('learn.practice.note')}</p>
        </div>
        <button className="btn-secondary text-xs" onClick={() => void fetchPractice()}>
          ↺ {t('learn.practice.again')}
        </button>
      </div>

      <div className="space-y-4">
        {questions.map((q, qi) => {
          const chosen = picked[q.id];
          const graded = Boolean(chosen);
          return (
            <article key={q.id} className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-brand-700 bg-brand-50 rounded-full px-3 py-1">
                  {t('lesson.question')} {qi + 1} {t('exam.of')} {questions.length}
                </span>
                <span className="text-xs font-mono text-gray-400">№ {q.number}</span>
              </div>

              {q.imagePath && (
                <div className="mb-3 bg-slate-50 border rounded-xl p-3 flex justify-center">
                  <img src={q.imagePath} alt="" className="max-h-52 object-contain" />
                </div>
              )}
              <h3 className="text-base font-semibold text-gray-900 mb-3 leading-snug">{txt(q.text)}</h3>

              <div className="space-y-2">
                {LETTERS.map((l) => {
                  const text = txt(q.options[l]);
                  const optImage = q.optionImages?.[l] ?? null;
                  if (!text && !optImage) return null;
                  const isChosen = chosen === l;
                  const isKey = q.correctLetter === l;
                  const cls = !graded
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
                      disabled={graded}
                      onClick={() => setPicked((p) => ({ ...p, [q.id]: l }))}
                      className={`w-full text-left flex items-center gap-3 rounded-xl border-2 px-4 py-2.5 transition-all ${cls}`}
                    >
                      <span
                        className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center font-bold text-sm ${
                          graded && isKey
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
                      {graded && isKey && <span className="ml-auto text-xs font-bold text-emerald-700">✓</span>}
                      {graded && isChosen && !isKey && <span className="ml-auto text-xs font-bold text-red-600">✗</span>}
                    </button>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>

      {/* bottom: run again once everything is answered */}
      {answered === questions.length && (
        <div className="card p-4 mt-3 flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-emerald-700">
            {t('learn.practice.score')
              .replace('{correct}', String(correct))
              .replace('{total}', String(questions.length))}
          </span>
          <button className="btn-primary text-sm" onClick={() => void fetchPractice()}>
            ↺ {t('learn.practice.again')}
          </button>
        </div>
      )}
    </div>
  );
}
