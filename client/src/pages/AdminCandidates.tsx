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
};

export default function AdminCandidates() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [rows, setRows] = useState<Candidate[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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
  const refreshEvent = useCallback(() => window.dispatchEvent(new Event('admin:refresh')), []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), perPage: '20' });
      if (search) params.set('search', search);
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
  }, [token, search, page]);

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
    });
    setPhotoFile(null);
    setModalOpen(true);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = {
        nationalId: form.nationalId.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        middleName: form.middleName.trim() || undefined,
        preferredLang: form.preferredLang,
        phone: form.phone.trim() || undefined,
        password: form.password.trim() || undefined,
      };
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
          <button className="btn-primary" onClick={openCreate}>+ {t('common.add')}</button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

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
              <div className="col-span-2">
                <label className="label">{t('admin.cand.photo')}</label>
                <div className="flex items-center gap-3">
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