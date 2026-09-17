import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type { Exam, ExamResult } from '../api/types';

const emptyForm = { title: '', description: '', timerMinutes: 30, passPercent: 80, numQuestions: 40, shuffleQuestions: true, shuffleOptions: false };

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
  const [resultsLoading, setResultsLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listExams(token);
      setExams(res.data as Exam[]);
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
    setForm({
      title: ex.title,
      description: ex.description ?? '',
      timerMinutes: ex.timerMinutes,
      passPercent: ex.passPercent,
      numQuestions: ex.numQuestions,
      shuffleQuestions: ex.shuffleQuestions,
      shuffleOptions: ex.shuffleOptions,
    });
    setModalOpen(true);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = { ...form, description: form.description || undefined };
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
    try {
      const res = await api.examResults(token, id);
      setResults(res.data as ExamResult[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setResultsLoading(false);
    }
  };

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
                </div>
                {ex.description && <p className="text-sm text-gray-500 mt-0.5">{ex.description}</p>}
                <div className="flex gap-4 mt-2 text-xs text-gray-500 flex-wrap">
                  <span>{ex.numQuestions}Q</span>
                  <span>⏱ {ex.timerMinutes}m</span>
                  <span>✓ {ex.passPercent}%</span>
                  <span>📄 {ex._count?.sessions ?? 0} sessions</span>
                  <span>🏆 {ex._count?.examResults ?? 0} results</span>
                </div>
              </div>
              <div className="flex gap-2 flex-wrap shrink-0">
                <button className="btn-ghost !py-1.5 text-xs" onClick={() => void openResults(ex.id)}>Results</button>
                <button className="btn-ghost !py-1.5 text-xs" onClick={() => openEdit(ex)}>{t('common.edit')}</button>
                {ex.status === 'DRAFT' && (
                  <button className="btn-success !py-1.5 text-xs" onClick={() => void setStatus(ex, 'ACTIVE')}>Activate</button>
                )}
                {ex.status === 'ACTIVE' && (
                  <button className="btn-secondary !py-1.5 text-xs" onClick={() => void setStatus(ex, 'CLOSED')}>Close</button>
                )}
                <button className="btn-ghost !py-1.5 text-xs !text-red-600" onClick={() => void remove(ex)} disabled={ex.status === 'ACTIVE'}>
                  {t('common.delete')}
                </button>
              </div>
            </div>
          ))}
          {exams.length === 0 && <p className="text-sm text-gray-500 text-center py-10">No exams yet. Create the first one.</p>}
        </div>
      )}

      {/* Create/Edit modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setModalOpen(false)}>
          <div className="bg-white rounded-xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900 mb-4">{editing ? t('common.edit') : '+ ' + t('common.add')} {t('admin.exams')}</h3>
            <div className="space-y-3">
              <div>
                <label className="label">Title *</label>
                <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <label className="label">Description</label>
                <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="label">Timer (min)</label>
                  <input className="input" type="number" min={1} value={form.timerMinutes}
                    onChange={(e) => setForm({ ...form, timerMinutes: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="label">Pass %</label>
                  <input className="input" type="number" min={1} max={100} value={form.passPercent}
                    onChange={(e) => setForm({ ...form, passPercent: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="label">Questions</label>
                  <input className="input" type="number" min={1} value={form.numQuestions}
                    onChange={(e) => setForm({ ...form, numQuestions: Number(e.target.value) })} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" className="h-4 w-4 rounded border-gray-300" checked={form.shuffleQuestions}
                  onChange={(e) => setForm({ ...form, shuffleQuestions: e.target.checked })} />
                Shuffle question order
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

      {/* Results modal */}
      {resultsOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setResultsOpen(null)}>
          <div className="bg-white rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <h3 className="font-bold text-gray-900">Results</h3>
              <button className="text-gray-400 hover:text-gray-600 text-xl" onClick={() => setResultsOpen(null)}>×</button>
            </div>
            <div className="overflow-y-auto flex-1">
              {resultsLoading ? (
                <Spinner />
              ) : results.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-10">No results yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase text-gray-500 border-b border-gray-200">
                      <th className="px-4 py-3">Candidate</th>
                      <th className="px-4 py-3">PC</th>
                      <th className="px-4 py-3">{t('adm.col.score')}</th>
                      <th className="px-4 py-3">{t('adm.col.result')}</th>
                      <th className="px-4 py-3">Duration</th>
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
                        <td className="px-4 py-2.5 font-mono text-xs text-gray-600">{r.pcCode ?? '—'}</td>
                        <td className="px-4 py-2.5 font-bold text-gray-800">{r.scorePercent}%</td>
                        <td className="px-4 py-2.5">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${r.passed ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                            {r.passed ? 'PASS' : 'FAIL'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-gray-600 text-xs">{r.durationSecs != null ? `${Math.floor(r.durationSecs / 60)}m ${r.durationSecs % 60}s` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}