import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type {
  AdminCourseSummary,
  Exam,
  ExamResult,
  LangCode,
  Question,
  SessionReview,
} from '../api/types';

const emptyForm = {
  title: '',
  description: '',
  timerMinutes: 30,
  passPercent: 80,
  numQuestions: 40,
  shuffleQuestions: true,
  shuffleOptions: false,
  courseId: '',
  priceRwf: 0,
  isFinal: false,
  useAll: false,
};

export default function AdminExams() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Exam | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [resultsOpen, setResultsOpen] = useState<string | null>(null);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [resultsSummary, setResultsSummary] = useState<{ attempts: number; candidates: number; passed: number; passRate: number; avgScore: number; bestScore: number } | null>(null);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [review, setReview] = useState<SessionReview | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewLang, setReviewLang] = useState<LangCode>('KI');
  const [courses, setCourses] = useState<AdminCourseSummary[]>([]);
  const [qmExam, setQmExam] = useState<Exam | null>(null);

  /** Questions the exam actually has: bank links + its own custom questions. */
  const setSizeOf = (ex: Exam | null) =>
    ex ? (ex._count?.questions ?? 0) + (ex._count?.customQuestions ?? 0) : 0;
  const setSize = setSizeOf(editing);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listExams(token);
      setExams(res.data as Exam[]);
      const c = await api.adminCourses(token);
      setCourses(c.data);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setModalOpen(true); };

  const openEdit = (ex: Exam) => {
    setEditing(ex);
    const size = setSizeOf(ex);
    setForm({
      title: ex.title,
      description: ex.description ?? '',
      timerMinutes: ex.timerMinutes,
      passPercent: ex.passPercent,
      numQuestions: ex.numQuestions,
      shuffleQuestions: ex.shuffleQuestions,
      shuffleOptions: ex.shuffleOptions,
      courseId: ex.courseId ?? '',
      priceRwf: ex.priceRwf ?? 0,
      isFinal: ex.isFinal ?? false,
      useAll: size > 0 && ex.numQuestions === size,
    });
    setModalOpen(true);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const { useAll, ...rest } = form;
      const payload = {
        ...rest,
        description: rest.description || undefined,
        courseId: rest.courseId || null,
        priceRwf: rest.priceRwf > 0 ? rest.priceRwf : null,
        numQuestions: useAll && setSize > 0 ? setSize : rest.numQuestions,
      };
      if (editing) await api.updateExam(token, editing.id, payload);
      else await api.createExam(token, payload);
      setModalOpen(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (ex: Exam, status: 'ACTIVE' | 'CLOSED') => {
    try {
      if (status === 'ACTIVE') await api.activateExam(token, ex.id);
      else await api.closeExam(token, ex.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async (ex: Exam) => {
    if (!window.confirm(`Delete exam "${ex.title}"?`)) return;
    try {
      await api.deleteExam(token, ex.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const openResults = async (id: string) => {
    setResultsOpen(id);
    setResultsLoading(true);
    setResultsSummary(null);
    try {
      const res = await api.examResults(token, id);
      setResults(res.data as ExamResult[]);
      setResultsSummary(res.summary ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setResultsLoading(false);
    }
  };

  const openReview = async (sessionId: string, preferredLang?: LangCode) => {
    if (preferredLang) setReviewLang(preferredLang);
    setReview(null);
    setReviewLoading(true);
    try {
      const res = await api.examSessionDetail(token, sessionId);
      const data = res.data as SessionReview;
      setReview(data);
      setReviewLang((data.candidate?.preferredLang ?? preferredLang ?? 'KI'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReviewLoading(false);
    }
  };

  const reviewTxt = (lt: { en: string; fr: string; ki: string }) =>
    lt[reviewLang.toLowerCase() as 'en' | 'fr' | 'ki'] || lt.en || '';

  const statusBadge = (s: Exam['status']) =>
    s === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700'
      : s === 'CLOSED' ? 'bg-gray-100 text-gray-500'
        : 'bg-amber-100 text-amber-700';

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-2xl font-bold text-gray-900">{t('admin.exams')}</h1>
        <button className="btn-primary" onClick={openCreate}>+ {t('common.add')}</button>
      </div>

      {error && <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      {loading ? (
        <Spinner label={t('common.loading')} />
      ) : (
        <div className="space-y-3">
          {exams.map((ex) => (
            <div key={ex.id} className="card p-4 flex items-start justify-between gap-4 flex-wrap">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-gray-900">{ex.title}</h3>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${statusBadge(ex.status)}`}>{ex.status}</span>
                  {ex.isFinal && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase bg-amber-100 text-amber-700">🎓 {t('admin.exam.finalBadge')}</span>
                  )}
                </div>
                {ex.description && <p className="text-sm text-gray-500 mt-0.5">{ex.description}</p>}
                {ex.courseTitle && (
                  <p className="text-xs text-brand-700 mt-1">
                    {t('admin.exam.courseLabel')}: {ex.courseTitle}
                  </p>
                )}
                <div className="flex gap-4 mt-2 text-xs text-gray-500 flex-wrap">
                  <span>{ex.numQuestions}Q</span>
                  <span>⏱ {ex.timerMinutes}m</span>
                  <span>✓ {ex.passPercent}%</span>
                  <span>📄 {ex._count?.sessions ?? 0} sessions</span>
                  <span>🏆 {ex._count?.finishedSessions ?? 0} results</span>
                </div>
              </div>
              <div className="flex gap-2 flex-wrap shrink-0">
                <button className="btn-secondary !py-1.5 text-xs" onClick={() => setQmExam(ex)}>
                  {t('admin.exam.manageQuestions')} ({ex._count?.questions ?? 0})
                </button>
                <button className="btn-ghost !py-1.5 text-xs" onClick={() => void openResults(ex.id)}>{t('admin.results')}</button>
                <button className="btn-ghost !py-1.5 text-xs" onClick={() => openEdit(ex)}>{t('common.edit')}</button>
                {ex.status === 'DRAFT' && (
                  <button className="btn-success !py-1.5 text-xs" onClick={() => void setStatus(ex, 'ACTIVE')}>{t('admin.activate')}</button>
                )}
                {ex.status === 'ACTIVE' && (
                  <button className="btn-secondary !py-1.5 text-xs" onClick={() => void setStatus(ex, 'CLOSED')}>{t('admin.close')}</button>
                )}
                <button className="btn-ghost !py-1.5 text-xs !text-red-600" onClick={() => void remove(ex)} disabled={ex.status === 'ACTIVE'}>
                  {t('common.delete')}
                </button>
              </div>
            </div>
          ))}
          {exams.length === 0 && <p className="text-sm text-gray-500 text-center py-10">{t('admin.noExams')}</p>}
        </div>
      )}

      {/* Create/Edit modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setModalOpen(false)}>
          <div className="bg-white rounded-xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900 mb-4">{editing ? t('common.edit') : '+ ' + t('common.add')} {t('admin.exams')}</h3>
            <div className="space-y-3">
              <div>
                <label className="label">{t('admin.exam.titleLabel')}</label>
                <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <label className="label">{t('admin.exam.descriptionLabel')}</label>
                <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="label">{t('admin.exam.timerLabel')}</label>
                  <input className="input" type="number" min={1} value={form.timerMinutes}
                    onChange={(e) => setForm({ ...form, timerMinutes: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="label">{t('admin.exam.passLabel')}</label>
                  <input className="input" type="number" min={1} max={100} value={form.passPercent}
                    onChange={(e) => setForm({ ...form, passPercent: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="label">{t('admin.exam.questionsLabel')}</label>
                  <input className="input" type="number" min={1} value={form.numQuestions} disabled={form.useAll}
                    onChange={(e) => setForm({ ...form, numQuestions: Number(e.target.value) })} />
                </div>
              </div>
              {setSize > 0 && (
                <label className="flex items-start gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4 mt-0.5 rounded border-gray-300"
                    checked={form.useAll}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        useAll: e.target.checked,
                        numQuestions: e.target.checked ? setSize : form.numQuestions,
                      })
                    }
                  />
                  <span>
                    {t('admin.exam.useAll')}
                    {form.useAll && (
                      <span className="block text-[10px] text-gray-400">
                        {t('admin.exam.useAllHint').replace('{count}', String(setSize))}
                      </span>
                    )}
                  </span>
                </label>
              )}
              <div className="max-w-xs">
                <label className="label">{t('admin.pricing.label')}</label>
                <div className="flex gap-4 mb-2">
                  {([0, 1] as const).map((mode) => (
                    <label key={mode} className="flex items-center gap-2 text-sm text-gray-700">
                      <input
                        type="radio"
                        className="h-4 w-4"
                        checked={(form.priceRwf > 0 ? 1 : 0) === mode}
                        onChange={() =>
                          setForm({ ...form, priceRwf: mode === 1 ? (form.priceRwf > 0 ? form.priceRwf : 500) : 0 })
                        }
                      />
                      {mode === 0 ? t('admin.pricing.free') : t('admin.pricing.paid')}
                    </label>
                  ))}
                </div>
                {form.priceRwf > 0 ? (
                  <>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      value={form.priceRwf}
                      onChange={(e) => setForm({ ...form, priceRwf: Math.max(1, Number(e.target.value) || 1) })}
                    />
                    <p className="text-[10px] text-gray-400 mt-1">{t('admin.pricing.paidHint')}</p>
                  </>
                ) : (
                  <p className="text-[10px] text-gray-400">{t('admin.pricing.freeHint')}</p>
                )}
              </div>
              <div>
                <label className="label">{t('admin.exam.courseLabel')}</label>
                <select className="input" value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })}>
                  <option value="">{t('admin.exam.noCourse')}</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.titleEn || c.titleKi || c.titleFr || c.code}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" className="h-4 w-4 rounded border-gray-300" checked={form.shuffleQuestions}
                  onChange={(e) => setForm({ ...form, shuffleQuestions: e.target.checked })} />
                {t('admin.exam.shuffleLabel')}
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" className="h-4 w-4 rounded border-gray-300" checked={form.isFinal}
                  onChange={(e) => setForm({ ...form, isFinal: e.target.checked })} disabled={!form.courseId} />
                <span>{t('admin.exam.isFinal')}</span>
              </label>
            </div>
            {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
            <div className="flex justify-end gap-2 mt-6">
              <button className="btn-secondary" onClick={() => setModalOpen(false)}>{t('common.cancel')}</button>
              <button className="btn-primary" onClick={() => void save()} disabled={saving || !form.title.trim()}>{saving ? t('common.loading') : t('common.save')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Question manager: bank picks + exam-owned custom questions */}
      {qmExam && (
        <ExamQuestionManager
          exam={qmExam}
          onClose={() => setQmExam(null)}
          onChanged={() => void load()}
        />
      )}

      {/* Results modal */}
      {resultsOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setResultsOpen(null)}>
          <div className="bg-white rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <h3 className="font-bold text-gray-900">{t('admin.results')}</h3>
              <button className="text-gray-400 hover:text-gray-600 text-xl" onClick={() => setResultsOpen(null)}>×</button>
            </div>
            <div className="overflow-y-auto flex-1">
              {resultsSummary && (
                <div className="grid grid-cols-3 gap-2 px-4 py-3 border-b border-gray-100">
                  <div className="rounded-lg bg-slate-50 p-2 text-center">
                    <p className="text-lg font-bold text-gray-900">{resultsSummary.attempts}</p>
                    <p className="text-[10px] uppercase tracking-wide text-gray-500">{t('admin.res.summ.attempts')}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2 text-center">
                    <p className="text-lg font-bold text-gray-900">{resultsSummary.passRate}%</p>
                    <p className="text-[10px] uppercase tracking-wide text-gray-500">{t('admin.res.summ.passRate')}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2 text-center">
                    <p className="text-lg font-bold text-gray-900">{resultsSummary.avgScore}%</p>
                    <p className="text-[10px] uppercase tracking-wide text-gray-500">{t('admin.res.summ.avg')}</p>
                  </div>
                </div>
              )}
              {resultsLoading ? (
                <Spinner />
              ) : results.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-10">{t('admin.noResults')}</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase text-gray-500 border-b border-gray-200">
                      <th className="px-4 py-3">{t('review.candidate')}</th>
                      <th className="px-4 py-3">{t('adm.col.attempt')}</th>
                      <th className="px-4 py-3">{t('adm.col.pc')}</th>
                      <th className="px-4 py-3">{t('adm.col.score')}</th>
                      <th className="px-4 py-3">{t('adm.col.result')}</th>
                      <th className="px-4 py-3">{t('adm.col.duration')}</th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((r) => (
                      <tr key={r.id} className="border-b border-gray-100 last:border-0">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            {r.candidate?.photoPath
                              ? <img src={r.candidate.photoPath} className="h-8 w-8 rounded-full object-cover" alt="" />
                              : <div className="h-8 w-8 rounded-full bg-gray-100" />}
                            <div>
                              <p className="font-semibold text-gray-800">{r.candidate?.name}</p>
                              <p className="text-[11px] text-gray-500">{r.candidate?.nationalId}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="text-xs font-bold bg-slate-100 text-gray-700 rounded-full px-2.5 py-0.5">#{r.attemptNo}</span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-gray-600">{r.pcCode ?? '—'}</td>
                        <td className="px-4 py-2.5 font-bold text-gray-800">{r.scorePercent}%</td>
                        <td className="px-4 py-2.5">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${r.passed ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                            {r.passed ? t('admin.pass') : t('admin.fail')}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-gray-600 text-xs">{r.durationSecs != null ? `${Math.floor(r.durationSecs / 60)}m ${r.durationSecs % 60}s` : '—'}</td>
                        <td className="px-4 py-2.5">
                          <button
                            className="btn-ghost !py-1 text-[11px]"
                            onClick={() => void openReview(r.sessionId, r.candidate?.preferredLang)}
                          >
                            {t('adm.detail')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Attempt review modal */}
      {(review || reviewLoading) && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-[60]" onClick={() => setReview(null)}>
          <div className="bg-white rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-bold text-gray-900">{t('review.title')}</h3>
                {review && (
                  <p className="text-xs text-gray-500 truncate mt-0.5">{review.exam.title} · {t('review.station')}: {review.pc?.code ?? '—'}</p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {review && (
                  <label className="flex items-center gap-2 text-xs text-gray-500">
                    {t('review.language')}
                    <select className="input !w-auto !py-1.5 text-xs" value={reviewLang} onChange={(e) => setReviewLang(e.target.value as LangCode)}>
                      <option value="KI">Kinyarwanda</option>
                      <option value="EN">English</option>
                      <option value="FR">Français</option>
                    </select>
                  </label>
                )}
                <button className="text-gray-400 hover:text-gray-600 text-xl" onClick={() => setReview(null)}>×</button>
              </div>
            </div>
            <div className="overflow-y-auto flex-1">
              {reviewLoading ? (
                <Spinner />
              ) : review ? (
                <div className="p-5 space-y-5">
                  {/* Candidate + score summary */}
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      {review.candidate.photoPath
                        ? <img src={review.candidate.photoPath} className="h-14 w-14 rounded-full object-cover border-2 border-brand-100" alt="" />
                        : <div className="h-14 w-14 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-xl font-bold">
                          {review.candidate.firstName[0]}{review.candidate.lastName[0]}
                        </div>}
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900">
                          {review.candidate.firstName} {review.candidate.middleName ? review.candidate.middleName + ' ' : ''}{review.candidate.lastName}
                        </p>
                        <p className="text-xs text-gray-500">{review.candidate.nationalId}</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {t('review.exam')}: <b>{review.exam.title}</b> · {t('review.date')}: {new Date(review.session.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {review.result && (
                      <div className="text-right shrink-0">
                        <div className={`text-3xl font-black ${review.result.passed ? 'text-emerald-600' : 'text-red-600'}`}>
                          {Math.round(review.result.scorePercent)}%
                        </div>
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${review.result.passed ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                          {review.result.passed ? t('admin.pass') : t('admin.fail')}
                        </span>
                        <p className="text-[11px] text-gray-500 mt-1.5">
                          <span className="text-emerald-600">{review.result.correctCount} ✓</span>
                          <span className="mx-1">·</span>
                          <span className="text-red-600">{review.result.wrongCount} ✗</span>
                          <span className="mx-1">·</span>
                          <span className="text-gray-400">{review.result.unansweredCount} —</span>
                        </p>
                        <p className="text-[11px] text-gray-400 mt-0.5">{t('review.passMark')}: {review.exam.passPercent}%</p>
                      </div>
                    )}
                  </div>

                  {/* Per-question detail */}
                  <div className="space-y-3">
                    {review.answers.length === 0 && <p className="text-sm text-gray-500 text-center py-8">No questions recorded.</p>}
                    {review.answers.map((a) => {
                      const sel = a.selectedLetter;
                      const cor = a.correctLetter;
                      const answered = sel != null;
                      const isCorrect = a.isCorrect === true;
                      const isWrong = a.isCorrect === false;
                      return (
                        <div key={a.number} className="border border-gray-200 rounded-xl p-4">
                          <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                            <span className="text-xs font-bold text-brand-700 bg-brand-50 rounded-full px-3 py-1">Q{a.number}</span>
                            {isCorrect ? (
                              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 rounded-full px-2.5 py-0.5">✓ {t('review.markCorrect')}</span>
                            ) : isWrong ? (
                              <span className="text-xs font-bold text-red-700 bg-red-50 rounded-full px-2.5 py-0.5">✗ {t('review.markWrong')}</span>
                            ) : (
                              <span className="text-xs font-bold text-gray-400 bg-gray-50 rounded-full px-2.5 py-0.5">—</span>
                            )}
                          </div>
                          {a.imagePath && (
                            <div className="mb-3 bg-slate-50 border rounded-lg p-2 flex justify-center">
                              <img src={a.imagePath} alt="" className="max-h-40 object-contain" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />
                            </div>
                          )}
                          {reviewTxt(a.text) && <p className="text-sm font-semibold text-gray-900 mb-3 leading-snug">{reviewTxt(a.text)}</p>}
                          <div className="space-y-1.5">
                            {(['A', 'B', 'C', 'D'] as const).map((l) => {
                              const opt = a.options[l];
                              const text = reviewTxt(opt);
                              const optImage = a.optionImages?.[l] ?? null;
                              if (!text && !optImage) return null;
                              const isSel = sel === l;
                              const isCor = cor === l;
                              const showCorrect = isCor && !isCorrect;
                              const cls = isSel
                                ? (isCorrect ? 'border-emerald-500 bg-emerald-50' : 'border-red-500 bg-red-50')
                                : (showCorrect ? 'border-emerald-400 bg-emerald-50/60' : 'border-gray-200 bg-white');
                              const badge = isSel
                                ? (isCorrect ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white')
                                : (showCorrect ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600');
                              return (
                                <div key={l} className={`flex items-center gap-2.5 rounded-lg border-2 px-3 py-2 ${cls}`}>
                                  <span className={`h-6 w-6 shrink-0 rounded-full flex items-center justify-center font-bold text-xs ${badge}`}>{l}</span>
                                  {optImage && <img src={optImage} alt="" className="h-9 w-11 shrink-0 object-contain rounded border bg-slate-50" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />}
                                  <div className="min-w-0">
                                    {text && <p className="text-sm text-gray-800 leading-snug">{text}</p>}
                                    {isSel && <p className="text-[11px] font-semibold text-gray-500 mt-0.5">{t('review.yourAnswer')}</p>}
                                    {showCorrect && <p className="text-[11px] font-semibold text-emerald-600 mt-0.5">{t('review.correctAnswer')}</p>}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {!answered && <p className="text-[11px] text-amber-600 mt-2">{t('review.noAnswer')}</p>}
                          {cor == null && <p className="text-[11px] text-gray-400 mt-2">{t('review.noKey')}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Question manager ----------

const LETTERS = ['A', 'B', 'C', 'D'] as const;
type Letter = (typeof LETTERS)[number];
type OptionKey = 'optionA' | 'optionB' | 'optionC' | 'optionD';

interface DraftContent {
  lang: LangCode;
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
}

const blankContent = (lang: LangCode): DraftContent => ({
  lang,
  text: '',
  optionA: '',
  optionB: '',
  optionC: '',
  optionD: '',
});

/** Prefer the requested language, then any translation that exists. */
const textFor = (q: Question, lang: LangCode) =>
  q.contents.find((c) => c.lang === lang)?.text ??
  q.contents.find((c) => c.lang === 'EN')?.text ??
  q.contents[0]?.text ??
  '';

function ExamQuestionManager({
  exam,
  onClose,
  onChanged,
}: {
  exam: Exam;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;

  const [selected, setSelected] = useState<Question[]>([]);
  const [custom, setCustom] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // bank search
  const [search, setSearch] = useState('');
  const [bankLang, setBankLang] = useState<LangCode>('EN');
  const [bank, setBank] = useState<Question[]>([]);
  const [bankTotal, setBankTotal] = useState(0);
  const [bankLoading, setBankLoading] = useState(false);
  const [bankErr, setBankErr] = useState('');
  const [addingAll, setAddingAll] = useState(false);
  const [allAdded, setAllAdded] = useState(false);

  // custom composer
  const [tab, setTab] = useState<'set' | 'custom'>('set');
  const [draft, setDraft] = useState<DraftContent[]>([blankContent('KI'), blankContent('EN'), blankContent('FR')]);
  const [correct, setCorrect] = useState<Letter>('A');
  const [draftErr, setDraftErr] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await api.examQuestionSet(token, exam.id);
      setSelected(res.data.selected);
      setCustom(res.data.custom);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, exam.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const loadBank = useCallback(async () => {
    setBankLoading(true);
    setBankErr('');
    try {
      const qs = new URLSearchParams({ lang: bankLang, perPage: '50' });
      if (search.trim()) qs.set('search', search.trim());
      const res = await api.listQuestions(token, `?${qs.toString()}`);
      setBank(res.data);
      setBankTotal(res.total);
    } catch (e) {
      setBankErr((e as Error).message);
    } finally {
      setBankLoading(false);
    }
  }, [token, search, bankLang]);

  useEffect(() => {
    setAllAdded(false);
    void loadBank();
  }, [loadBank]);

  const selectedIds = useMemo(() => new Set(selected.map((q) => q.id)), [selected]);

  /**
   * Replaces the whole link set, so the ids must include this exam's custom
   * questions — the server drops every link before recreating them.
   */
  const persistSet = async (ids: string[]) => {
    setBusy(true);
    setErr('');
    setAllAdded(false);
    try {
      await api.saveExamQuestions(token, exam.id, ids);
      await reload();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addBankQuestion = async (q: Question) => {
    if (selectedIds.has(q.id)) return;
    await persistSet([...selected.map((x) => x.id), q.id]);
  };

  /** Links every question the current search matches — the server list is paginated at 200. */
  const addAllMatching = async () => {
    const qs = new URLSearchParams({ lang: bankLang, perPage: '200' });
    if (search.trim()) qs.set('search', search.trim());
    setAddingAll(true);
    setErr('');
    try {
      const first = await api.listQuestions(token, `?${qs.toString()}`);
      const ids = new Set<string>([...selected.map((q) => q.id), ...custom.map((q) => q.id)]);
      for (const q of first.data) ids.add(q.id);
      const pages = Math.ceil(first.total / 200);
      for (let page = 2; page <= pages; page++) {
        qs.set('page', String(page));
        const next = await api.listQuestions(token, `?${qs.toString()}`);
        for (const q of next.data) ids.add(q.id);
      }
      await persistSet([...ids]);
      setAllAdded(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setAddingAll(false);
    }
  };

  const removeQuestion = async (q: Question) => {
    if (!window.confirm(t('admin.exam.confirmRemove').replace('{num}', String(q.number)))) return;
    setBusy(true);
    setErr('');
    setAllAdded(false);
    try {
      const wasCustom = q.customExamId === exam.id;
      await api.removeExamQuestion(token, exam.id, q.id);
      if (wasCustom) setCustom((items) => items.filter((x) => x.id !== q.id));
      else setSelected((items) => items.filter((x) => x.id !== q.id));
      await reload();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const optionKey = (l: Letter) => `option${l}` as const;

  const setField = (lang: LangCode, field: 'text' | OptionKey, value: string) =>
    setDraft((rows) => rows.map((r) => (r.lang === lang ? { ...r, [field]: value } : r)));

  const createCustom = async () => {
    const contents = draft.filter((r) => r.text.trim());
    if (contents.length === 0) {
      setDraftErr(t('admin.exam.customHint'));
      return;
    }
    for (const c of contents) {
      const missing = LETTERS.filter((l) => !c[optionKey(l)].trim());
      if (missing.length) {
        setDraftErr(`${t('admin.exam.customHint')} (${missing.join(', ')})`);
        return;
      }
    }
    setDraftErr('');
    setBusy(true);
    setErr('');
    try {
      await api.createExamCustomQuestion(token, exam.id, {
        correctLetter: correct,
        contents: contents.map((c) => ({
          lang: c.lang,
          text: c.text.trim(),
          optionA: c.optionA.trim(),
          optionB: c.optionB.trim(),
          optionC: c.optionC.trim(),
          optionD: c.optionD.trim(),
        })),
      });
      setDraft([blankContent('KI'), blankContent('EN'), blankContent('FR')]);
      setCorrect('A');
      await reload();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Bank + custom, deduplicated: custom questions are already linked to the exam.
  const effective = useMemo(() => {
    const byId = new Map<string, Question>();
    for (const q of selected) byId.set(q.id, q);
    for (const q of custom) if (!byId.has(q.id)) byId.set(q.id, q);
    return [...byId.values()];
  }, [selected, custom]);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-5xl max-h-[88vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-bold text-gray-900 truncate">
              {t('admin.exam.manageQuestions')} — {exam.title}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">{t('admin.exam.questionSetHint')}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              className={`btn-ghost !py-1.5 text-xs ${tab === 'set' ? '!bg-brand-50 !text-brand-700' : ''}`}
              onClick={() => setTab('set')}
            >
              {t('admin.exam.pickFromBank')} ({selected.filter((q) => q.customExamId !== exam.id).length})
            </button>
            <button
              className={`btn-ghost !py-1.5 text-xs ${tab === 'custom' ? '!bg-brand-50 !text-brand-700' : ''}`}
              onClick={() => setTab('custom')}
            >
              {t('admin.exam.writeCustom')} ({custom.length})
            </button>
            <button className="text-gray-400 hover:text-gray-600 text-xl" onClick={onClose}>×</button>
          </div>
        </div>

        {err && <p className="mx-5 mt-3 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</p>}

        <div className="p-5 overflow-y-auto flex-1">
          <div className="mb-4 flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm text-gray-700">
              <b>{effective.length}</b> {t('admin.exam.questionsLabel').toLowerCase()}
            </p>
            {effective.some((q) => q.customExamId !== exam.id) && (
              <button
                className="btn-secondary !py-1.5 text-xs"
                disabled={busy}
                onClick={() => void persistSet(custom.map((q) => q.id))}
              >
                {t('admin.exam.clearBank')}
              </button>
            )}
          </div>

          {loading ? (
            <Spinner />
          ) : effective.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-6">{t('admin.exam.selectedEmpty')}</p>
          ) : (
            <ol className="space-y-1.5 mb-6">
              {effective.map((q, i) => {
                const isCustom = q.customExamId === exam.id;
                return (
                  <li key={q.id} className="flex items-center gap-2.5 border border-gray-200 rounded-lg px-2.5 py-2">
                    <span className="text-[11px] font-bold text-gray-400 w-6">{i + 1}</span>
                    {q.imagePath && <img src={q.imagePath} alt="" className="h-8 w-10 object-contain border rounded bg-slate-50" />}
                    <span className="text-sm text-gray-800 truncate flex-1">{textFor(q, bankLang)}</span>
                    {isCustom && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700">
                        {t('admin.exam.customBadge')}
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-gray-400">#{q.number}</span>
                    <button
                      className="btn-ghost !px-2 !py-0.5 text-xs !text-red-600"
                      disabled={busy}
                      onClick={() => void removeQuestion(q)}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ol>
          )}

          {tab === 'set' ? (
            <section>
              <div className="flex items-end gap-2 mb-3">
                <div className="flex-1">
                  <label className="label">{t('admin.exam.bankSearch')}</label>
                  <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <select className="input !w-auto" value={bankLang} onChange={(e) => setBankLang(e.target.value as LangCode)}>
                  <option value="KI">Kinyarwanda</option>
                  <option value="EN">English</option>
                  <option value="FR">Français</option>
                </select>
              </div>

              {bankErr && <p className="text-xs text-red-600 mb-2">{bankErr}</p>}
              {bankLoading ? (
                <Spinner />
              ) : bank.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6">{t('admin.exam.noBankResults')}</p>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-[11px] text-gray-400">
                      {bank.length} / {bankTotal}
                    </p>
                    <button
                      className="btn-secondary !py-1.5 text-xs shrink-0"
                      disabled={busy || addingAll || allAdded || bankTotal === 0}
                      onClick={() => void addAllMatching()}
                    >
                      {addingAll
                        ? t('common.loading')
                        : t('admin.exam.addAll').replace('{count}', String(bankTotal))}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {bank.map((q) => {
                      const inSet = selectedIds.has(q.id);
                      return (
                        <div key={q.id} className="flex items-center gap-2.5 rounded-lg border border-gray-200 px-2.5 py-2">
                          {q.imagePath ? (
                            <img src={q.imagePath} alt="" className="h-8 w-10 object-contain border rounded bg-slate-50" />
                          ) : (
                            <div className="h-8 w-10 rounded border border-dashed border-gray-300" />
                          )}
                          <span className="text-sm text-gray-700 truncate flex-1">{textFor(q, bankLang)}</span>
                          {q.category && <span className="text-[10px] text-gray-400">{q.category}</span>}
                          <span className="text-[10px] font-mono text-gray-400">#{q.number}</span>
                          <button
                            className={`btn-secondary !px-2 !py-0.5 text-[11px] shrink-0 ${inSet ? '!bg-emerald-50 !text-emerald-700 !border-emerald-200' : ''}`}
                            disabled={busy || inSet}
                            onClick={() => void addBankQuestion(q)}
                          >
                            {inSet ? '✓' : '+'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          ) : (
            <section>
              <p className="text-[11px] text-gray-500 mb-3">{t('admin.exam.customHint')}</p>

              <div className="mb-3 flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-gray-500">{t('admin.q.correct')}</span>
                {LETTERS.map((l) => (
                  <button
                    key={l}
                    className={`h-8 w-8 rounded-full font-bold text-xs border-2 ${
                      correct === l ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-gray-200 bg-white text-gray-600'
                    }`}
                    onClick={() => setCorrect(l)}
                  >
                    {l}
                  </button>
                ))}
              </div>

              <div className="grid md:grid-cols-3 gap-3">
                {draft.map((row) => (
                  <div key={row.lang} className="border border-gray-200 rounded-lg p-3">
                    <p className="text-xs font-bold text-gray-500 mb-2">{row.lang}</p>
                    <textarea
                      className="input !h-20 resize-y"
                      placeholder={t('admin.q.text')}
                      value={row.text}
                      onChange={(e) => setField(row.lang, 'text', e.target.value)}
                    />
                    <div className="mt-2 space-y-1.5">
                      {LETTERS.map((l) => (
                        <div key={l} className="flex items-center gap-1.5">
                          <span
                            className={`h-6 w-6 shrink-0 rounded-full flex items-center justify-center font-bold text-[10px] ${
                              correct === l ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {l}
                          </span>
                          <input
                            className="input !py-1.5 text-xs"
                            value={row[optionKey(l)]}
                            onChange={(e) => setField(row.lang, optionKey(l), e.target.value)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {draftErr && <p className="text-xs text-red-600 mt-3">{draftErr}</p>}

              <div className="flex justify-end gap-2 mt-4">
                <button
                  className="btn-secondary text-sm"
                  onClick={() => setDraft([blankContent('KI'), blankContent('EN'), blankContent('FR')])}
                >
                  {t('common.reset')}
                </button>
                <button className="btn-primary text-sm" disabled={busy} onClick={() => void createCustom()}>
                  {t('admin.exam.writeCustom')}
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}