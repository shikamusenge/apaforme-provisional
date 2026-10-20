import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import AssignModal from '../components/AssignModal';
import type { Candidate, Pc } from '../api/types';

const emptyForm = {
  nationalId: '',
  firstName: '',
  lastName: '',
  middleName: '',
  preferredLang: 'KI' as 'KI' | 'EN' | 'FR',
  photoPath: '',
  phone: '',
  password: '',
  purchasedTrials: '',
  maxTrials: '',
  durationMinutes: '',
  status: 'ACTIVE' as 'ACTIVE' | 'BLOCKED',
};

export default function AdminCandidates() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [rows, setRows] = useState<Candidate[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Candidate | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pcs, setPcs] = useState<Pc[]>([]);
  const [assignSel, setAssignSel] = useState<Record<string, string>>({});
  const [actingPc, setActingPc] = useState<string | null>(null);
  const [assignDetail, setAssignDetail] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState<string | null>(null);
  const [historyData, setHistoryData] = useState<{ exams: unknown[]; lessons: unknown[] } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const refreshEvent = useCallback(() => window.dispatchEvent(new Event('admin:refresh')), []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), perPage: '20' });
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      const [res, pcsRes] = await Promise.all([
        api.listCandidates(token, `?${params.toString()}`),
        api.listPcs(token),
      ]);
      setRows(res.data as Candidate[]);
      setTotal(res.total);
      setPcs(pcsRes.data as Pc[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, search, statusFilter, page]);

  const assignCandidatePc = async (candidateId: string, pcId: string) => {
    if (!pcId) return;
    setActingPc(candidateId);
    setError('');
    try {
      await api.assignPc(token, candidateId, pcId);
      setAssignSel((s) => ({ ...s, [candidateId]: '' }));
      await load();
      refreshEvent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActingPc(null);
    }
  };

  const releaseCandidatePc = async (candidateId: string) => {
    setActingPc(candidateId);
    setError('');
    try {
      await api.releasePc(token, candidateId);
      await load();
      refreshEvent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActingPc(null);
    }
  };

  useEffect(() => {
    const iv = setInterval(load, 15000);
    void load();
    return () => clearInterval(iv);
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setPhotoFile(null);
    setModalOpen(true);
  };

  const openEdit = (c: Candidate) => {
    setEditing(c);
    setForm({
      nationalId: c.nationalId,
      firstName: c.firstName,
      lastName: c.lastName,
      middleName: c.middleName ?? '',
      preferredLang: c.preferredLang,
      photoPath: c.photoPath ?? '',
      phone: c.phone ?? '',
      password: '',
      purchasedTrials: String(c.purchasedTrials ?? 0),
      maxTrials: c.maxTrials != null ? String(c.maxTrials) : '',
      durationMinutes: c.durationMinutes != null ? String(c.durationMinutes) : '',
      status: c.status,
    });
    setPhotoFile(null);
    setModalOpen(true);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        nationalId: form.nationalId.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        middleName: form.middleName.trim() || undefined,
        preferredLang: form.preferredLang,
        phone: form.phone.trim() || undefined,
        password: form.password.trim() || undefined,
      };
      if (editing) {
        payload.status = form.status;
        if (form.purchasedTrials.trim() !== '') payload.purchasedTrials = Number(form.purchasedTrials);
        payload.maxTrials = form.maxTrials.trim() === '' ? null : Number(form.maxTrials);
        payload.durationMinutes = form.durationMinutes.trim() === '' ? null : Number(form.durationMinutes);
      }
      let id: string;
      if (editing) {
        await api.updateCandidate(token, editing.id, payload);
        id = editing.id;
        if (photoFile) await uploadPhoto(id);
      } else {
        const created = await api.createCandidate(token, payload);
        id = (created.data as Candidate).id;
        if (photoFile) await uploadPhoto(id);
      }
      setModalOpen(false);
      await load();
      refreshEvent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (candidateId: string) => {
    if (!photoFile) return;
    const fd = new FormData();
    fd.append('photo', photoFile);
    await fetch(`/api/admin/candidates/${candidateId}/photo`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
  };

  const remove = async (c: Candidate) => {
    if (!window.confirm(`${t('common.delete')} ${c.firstName} ${c.lastName}?`)) return;
    try {
      await api.deleteCandidate(token, c.id);
      await load();
      refreshEvent();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const toggleStatus = async (c: Candidate) => {
    const next = c.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE';
    if (next === 'BLOCKED' && !window.confirm(t('admin.cand.blockConfirm').replace('{name}', `${c.firstName} ${c.lastName}`))) return;
    setActingPc(c.id);
    setError('');
    try {
      await api.updateCandidate(token, c.id, { status: next });
      await load();
      refreshEvent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActingPc(null);
    }
  };

  const resetPassword = async (c: Candidate) => {
    const pw = window.prompt(t('admin.cand.resetPwPrompt').replace('{name}', `${c.firstName} ${c.lastName}`));
    if (pw === null) return;
    if (pw.trim().length < 6) {
      setError(t('admin.cand.shortPassword'));
      return;
    }
    setActingPc(c.id);
    setError('');
    try {
      await api.updateCandidate(token, c.id, { password: pw.trim() });
      setNotice(t('admin.cand.resetPwDone').replace('{name}', `${c.firstName} ${c.lastName}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActingPc(null);
    }
  };

  const openHistory = async (c: Candidate) => {
    setHistoryOpen(c.id);
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const res = await api.candidateHistory(token, c.id);
      const data = res.data as { exams: unknown[]; lessons: unknown[] };
      setHistoryData(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setHistoryLoading(false);
    }
  };

  const resetLessons = async (c: Candidate) => {
    if (!window.confirm(t('admin.cand.resetLessonsConfirm').replace('{name}', `${c.firstName} ${c.lastName}`))) return;
    setActingPc(c.id);
    setError('');
    try {
      const res = await api.resetCandidateLessons(token, c.id);
      setNotice(t('admin.cand.resetLessonsDone').replace('{n}', String(res.lessonsReset)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActingPc(null);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('admin.candidates')}</h1>
          <p className="text-sm text-gray-500">{total} {t('common.total')}</p>
        </div>
        <div className="flex gap-2">
          <input
            className="input !w-64"
            placeholder={t('common.search')}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
          <select
            className="input !w-40"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          >
            <option value="">{t('common.all')}</option>
            <option value="ACTIVE">{t('admin.cand.statusActive')}</option>
            <option value="BLOCKED">{t('admin.cand.statusBlocked')}</option>
          </select>
          <button className="btn-primary" onClick={openCreate}>+ {t('common.add')}</button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      {notice && <p className="text-sm text-emerald-700 mb-4 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{notice}</p>}

      {loading ? (
        <Spinner label={t('common.loading')} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-500 border-b border-gray-200">
                <th className="px-4 py-3">{t('adm.col.name')}</th>
                <th className="px-4 py-3">{t('adm.col.nationalId')}</th>
                <th className="px-4 py-3">{t('adm.col.lang')}</th>
                <th className="px-4 py-3">{t('adm.col.pc')}</th>
                <th className="px-4 py-3">{t('admin.assignCourse')}</th>
                <th className="px-4 py-3">{t('admin.assignExam')}</th>
                <th className="px-4 py-3">{t('admin.assignRules')}</th>
                <th className="px-4 py-3">{t('adm.col.status')}</th>
                <th className="px-4 py-3 text-right">{t('admin.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      {c.photoPath ? (
                        <img src={c.photoPath} alt="" className="h-9 w-9 rounded-full object-cover" />
                      ) : (
                        <div className="h-9 w-9 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-bold text-sm">
                          {c.firstName[0]}{c.lastName[0]}
                        </div>
                      )}
                      <span className="font-semibold text-gray-800 whitespace-nowrap">
                        {c.firstName} {c.middleName ? c.middleName + ' ' : ''}{c.lastName}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">{c.nationalId}</td>
                  <td className="px-4 py-2.5">
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{c.preferredLang}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    {c.pc ? (
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded">{c.pc.code}</span>
                        <button
                          className="btn-ghost !px-2 !py-0.5 text-[11px] !text-red-600"
                          onClick={() => void releaseCandidatePc(c.id)}
                          disabled={actingPc === c.id}
                        >
                          {actingPc === c.id ? '…' : t('common.release')}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <select
                          className="input !px-2 !py-1 !text-xs !w-32"
                          value={assignSel[c.id] ?? ''}
                          onChange={(e) => setAssignSel((s) => ({ ...s, [c.id]: e.target.value }))}
                        >
                          <option value="">{t('common.selectPc')}</option>
                          {pcs.filter((p) => !p.candidate).map((p) => (
                            <option key={p.id} value={p.id}>{p.code}</option>
                          ))}
                        </select>
                        <button
                          className="btn-primary !px-2 !py-1 text-[11px]"
                          onClick={() => void assignCandidatePc(c.id, assignSel[c.id] ?? '')}
                          disabled={actingPc === c.id || !assignSel[c.id]}
                        >
                          {actingPc === c.id ? '…' : t('common.assign')}
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${c.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">
                    <span className="text-xs">
                      {c.courseTitle ?? <span className="text-gray-300">—</span>}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">
                    {c.assignedExam ? (
                      <span className="text-xs font-semibold text-brand-700">{c.assignedExam.title}</span>
                    ) : (
                      <span className="text-xs text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">
                    <span className="text-xs">
                      {c.maxTrials ? `${c.maxTrials} ${t('admin.trialsCard')}` : ''}
                      {c.maxTrials && c.durationMinutes ? ' · ' : ''}
                      {c.durationMinutes ? `${c.durationMinutes} min` : ''}
                      {!c.maxTrials && !c.durationMinutes && <span className="text-gray-300">—</span>}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setAssignDetail(c.id)}>
                      {t('admin.assignTitle')}
                    </button>
                    <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => openEdit(c)}>{t('common.edit')}</button>
                    <button
                      className="btn-ghost !px-2 !py-1 text-xs"
                      onClick={() => void toggleStatus(c)}
                      disabled={actingPc === c.id}
                    >
                      {actingPc === c.id ? '…' : c.status === 'ACTIVE' ? t('admin.cand.block') : t('admin.cand.unblock')}
                    </button>
                    <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => void resetPassword(c)}>
                      {t('admin.cand.resetPw')}
                    </button>
                    <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => void openHistory(c)}>
                      {t('admin.cand.history')}
                    </button>
                    <button
                      className="btn-ghost !px-2 !py-1 text-xs"
                      onClick={() => void resetLessons(c)}
                      disabled={actingPc === c.id}
                    >
                      {actingPc === c.id ? '…' : t('admin.cand.resetLessons')}
                    </button>
                    <button className="btn-ghost !px-2 !py-1 text-xs !text-red-600" onClick={() => void remove(c)} disabled={!!c.pc}>
                      {t('common.delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center gap-2 mt-4">
        <button className="btn-secondary !py-1 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>←</button>
        <span className="text-sm text-gray-600">{t('common.page')} {page}</span>
        <button className="btn-secondary !py-1 text-xs" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>→</button>
      </div>

      {/* Per-candidate history: exam attempts + lesson progress */}
      {historyOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setHistoryOpen(null)}>
          <div className="bg-white rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <h3 className="font-bold text-gray-900">{t('admin.cand.history')}</h3>
              <button className="text-gray-400 hover:text-gray-600 text-xl" onClick={() => setHistoryOpen(null)}>×</button>
            </div>
            <div className="overflow-y-auto flex-1 p-4 space-y-4">
              {historyLoading || !historyData ? (
                <Spinner />
              ) : (
                <>
                  <section>
                    <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">{t('portal.results.exams')}</h4>
                    {historyData.exams.length === 0 ? (
                      <p className="text-sm text-gray-500">{t('admin.cand.historyEmptyExams')}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {(historyData.exams as { id: string; examTitle: string; passed: boolean; scorePercent: number; correctCount: number; totalQuestions: number; awardedAt: string; pcCode: string | null }[]).map((r) => (
                          <div key={r.id} className="flex items-center justify-between gap-3 text-sm border border-gray-100 rounded-lg px-3 py-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-gray-800 truncate">{r.examTitle}</p>
                              <p className="text-[11px] text-gray-500">
                                {r.correctCount}/{r.totalQuestions} · {new Date(r.awardedAt).toLocaleString()}
                                {r.pcCode ? ` · ${r.pcCode}` : ''}
                              </p>
                            </div>
                            <span className={`text-xs font-bold rounded-full px-2.5 py-1 shrink-0 ${r.passed ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                              {r.scorePercent}% {r.passed ? t('admin.pass') : t('admin.fail')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                  <section>
                    <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">{t('portal.results.lessons')}</h4>
                    {historyData.lessons.length === 0 ? (
                      <p className="text-sm text-gray-500">{t('admin.cand.historyEmptyLessons')}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {(historyData.lessons as { lessonId: string; lessonSlug: string; contentRead: boolean; bestPercent: number | null; quizAttempts: number; completedAt: string | null }[]).map((l) => (
                          <div key={l.lessonId} className="flex items-center justify-between gap-3 text-sm border border-gray-100 rounded-lg px-3 py-2">
                            <p className="font-mono text-xs text-gray-700 truncate">{l.lessonSlug}</p>
                            <div className="flex gap-2 shrink-0 text-xs">
                              <span className={l.contentRead ? 'text-emerald-600 font-semibold' : 'text-gray-400'}>
                                {t('portal.results.read')}
                              </span>
                              <span className="text-gray-600">{l.quizAttempts}×</span>
                              <span className={l.bestPercent != null && l.bestPercent >= 80 ? 'text-emerald-600 font-semibold' : 'text-gray-600'}>
                                {l.bestPercent != null ? `${l.bestPercent}%` : '—'}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Course / exam / rules editor */}
      {assignDetail && (
        <AssignModal
          mode="editCandidate"
          candidate={rows.find((c) => c.id === assignDetail) ?? null}
          onClose={() => setAssignDetail(null)}
          onSaved={async () => {
            await load();
            refreshEvent();
          }}
        />
      )}

      {/* Create/Edit modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setModalOpen(false)}>
          <div className="bg-white rounded-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              {editing ? `${t('common.edit')} ${t('admin.candidates')}` : `+ ${t('common.add')} ${t('admin.candidates')}`}
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="label">{t('admin.cand.nationalId')}</label>
                <input className="input" value={form.nationalId} onChange={(e) => setForm({ ...form, nationalId: e.target.value })} />
              </div>
              <div>
                <label className="label">{t('admin.cand.firstName')}</label>
                <input className="input" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </div>
              <div>
                <label className="label">{t('admin.cand.lastName')}</label>
                <input className="input" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label className="label">{t('admin.cand.middleName')}</label>
                <input className="input" value={form.middleName} onChange={(e) => setForm({ ...form, middleName: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label className="label">{t('admin.cand.preferredLang')}</label>
                <select
                  className="input"
                  value={form.preferredLang}
                  onChange={(e) => setForm({ ...form, preferredLang: e.target.value as 'KI' | 'EN' | 'FR' })}
                >
                  <option value="KI">Kinyarwanda</option>
                  <option value="EN">English</option>
                  <option value="FR">Français</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="label">{t('admin.cand.phone')}</label>
                <input
                  className="input"
                  placeholder="07XXXXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
                <p className="text-[10px] text-gray-400 mt-1">{t('admin.cand.phoneHint')}</p>
              </div>
              <div className="col-span-2">
                <label className="label">{t('admin.cand.password')}</label>
                <input
                  className="input"
                  type="text"
                  placeholder={editing ? t('admin.cand.passwordKeep') : ''}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                <p className="text-[10px] text-gray-400 mt-1">{t('admin.cand.passwordHint')}</p>
              </div>
              {editing && (
                <>
                  <div>
                    <label className="label">{t('admin.cand.boughtTrials')}</label>
                    <input
                      className="input"
                      inputMode="numeric"
                      value={form.purchasedTrials}
                      onChange={(e) => setForm({ ...form, purchasedTrials: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label">{t('admin.trials')}</label>
                    <input
                      className="input"
                      inputMode="numeric"
                      placeholder="—"
                      value={form.maxTrials}
                      onChange={(e) => setForm({ ...form, maxTrials: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label">{t('admin.duration')}</label>
                    <input
                      className="input"
                      inputMode="numeric"
                      placeholder="—"
                      value={form.durationMinutes}
                      onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label">{t('adm.col.status')}</label>
                    <select
                      className="input"
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as 'ACTIVE' | 'BLOCKED' })}
                    >
                      <option value="ACTIVE">{t('admin.cand.statusActive')}</option>
                      <option value="BLOCKED">{t('admin.cand.statusBlocked')}</option>
                    </select>
                  </div>
                </>
              )}
              <div className="col-span-2">
                <label className="label">{t('admin.cand.photo')}</label>                <div className="flex items-center gap-3">
                  <input ref={fileRef} type="file" accept="image/*" className="hidden"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} />
                  <button type="button" className="btn-secondary text-xs" onClick={() => fileRef.current?.click()}>
                    {photoFile ? photoFile.name : t('admin.cand.choosePhoto')}
                  </button>
                  {(photoFile || form.photoPath) && (
                    <img
                      src={photoFile ? URL.createObjectURL(photoFile) : form.photoPath}
                      alt=""
                      className="h-10 w-10 rounded-full object-cover"
                    />
                  )}
                </div>
              </div>
            </div>

            {error && <p className="text-sm text-red-600 mt-3">{error}</p>}

            <div className="flex justify-end gap-2 mt-6">
              <button className="btn-secondary" onClick={() => setModalOpen(false)}>{t('common.cancel')}</button>
              <button className="btn-primary" onClick={() => void save()} disabled={saving || !form.nationalId.trim() || !form.firstName.trim() || !form.lastName.trim()}>
                {saving ? t('common.loading') : t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}