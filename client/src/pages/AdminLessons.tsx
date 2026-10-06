import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type { AdminLessonSummary } from '../api/types';

const blankForm = { title: '', category: '', order: 0, status: 'DRAFT' as 'DRAFT' | 'PUBLISHED' };

export default function AdminLessons() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const token = localStorage.getItem('adminToken')!;
  const [rows, setRows] = useState<AdminLessonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [openCreate, setOpenCreate] = useState(false);
  const [form, setForm] = useState(blankForm);
  const [createError, setCreateError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.adminLessons(token);
      setRows(res.data as AdminLessonSummary[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!form.title.trim()) {
      setCreateError(t('admin.lesson.titleRequired'));
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const res = await api.createLesson(token, {
        status: form.status,
        order: form.order,
        category: form.category.trim() || null,
        titles: [{ lang: 'EN', title: form.title.trim() }],
      });
      navigate(`/admin/lessons/${res.data.id}`);
    } catch (e) {
      setCreateError((e as Error).message);
      setCreating(false);
    }
  };

  const toggleStatus = async (l: AdminLessonSummary) => {
    setError('');
    try {
      await api.updateLesson(token, l.id, { status: l.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async (l: AdminLessonSummary) => {
    if (!window.confirm(t('admin.lesson.deleteConfirm').replace('{title}', l.titleEn || l.slug))) return;
    setError('');
    try {
      await api.deleteLesson(token, l.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('admin.lesson.title')}</h1>
          <p className="text-sm text-gray-500">{t('admin.lesson.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/lessons" target="_blank" className="btn-secondary text-sm">
            {t('admin.lesson.viewPublic')} ↗
          </Link>
          <button
            className="btn-primary text-sm"
            onClick={() => {
              setForm(blankForm);
              setCreateError('');
              setOpenCreate(true);
            }}
          >
            + {t('common.add')}
          </button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}

      {loading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <div className="card p-10 text-center text-sm text-gray-500">{t('admin.lesson.empty')}</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">{t('admin.lesson.orderCol')}</th>
                <th className="px-4 py-3">{t('admin.lesson.cover')}</th>
                <th className="px-4 py-3">{t('admin.lesson.titleCol')}</th>
                <th className="px-4 py-3">{t('admin.lesson.category')}</th>
                <th className="px-4 py-3">{t('admin.lesson.blocks')}</th>
                <th className="px-4 py-3">{t('admin.lesson.quiz')}</th>
                <th className="px-4 py-3">{t('admin.lesson.status')}</th>
                <th className="px-4 py-3 text-right">{t('admin.lesson.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} className="border-t border-gray-100">
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-500">{l.order}</td>
                  <td className="px-4 py-2.5">
                    {l.coverPath ? (
                      <img src={l.coverPath} alt="" className="h-9 w-14 object-contain border rounded bg-slate-50" />
                    ) : (
                      <div className="h-9 w-14 rounded border border-dashed border-gray-300" />
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <Link to={`/admin/lessons/${l.id}`} className="font-semibold text-gray-900 hover:text-brand-700">
                      {l.titleEn || l.slug}
                    </Link>
                    <p className="text-[11px] text-gray-400 truncate max-w-xs">
                      {l.titleKi ? `KI: ${l.titleKi}` : ''}
                      {l.titleKi && l.titleFr ? ' · ' : ''}
                      {l.titleFr ? `FR: ${l.titleFr}` : ''}
                    </p>
                    <p className="text-[11px] font-mono text-gray-400">/{l.slug}</p>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">{l.category || '—'}</td>
                  <td className="px-4 py-2.5 text-gray-600">{l.blockCount}</td>
                  <td className="px-4 py-2.5 text-gray-600">{l.quizCount}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`text-[11px] font-bold rounded-full px-2.5 py-0.5 ${
                        l.status === 'PUBLISHED' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {l.status === 'PUBLISHED' ? t('admin.lesson.published') : t('admin.lesson.draft')}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => toggleStatus(l)}>
                        {l.status === 'PUBLISHED' ? t('admin.lesson.unpublish') : t('admin.lesson.publish')}
                      </button>
                      <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => navigate(`/admin/lessons/${l.id}`)}>
                        {t('common.edit')}
                      </button>
                      <button className="btn-ghost !px-2 !py-1 text-xs !text-red-600" onClick={() => remove(l)}>
                        {t('common.delete')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New lesson */}
      {openCreate ? (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="card w-full max-w-md p-5">
            <h3 className="text-lg font-bold text-gray-900 mb-4">{t('admin.lesson.new')}</h3>
            <div className="space-y-3">
              <div>
                <label className="label">{t('admin.lesson.titleEn')}</label>
                <input
                  className="input"
                  autoFocus
                  value={form.title}
                  placeholder={t('admin.lesson.titlePlaceholder')}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">{t('admin.lesson.category')}</label>
                  <input
                    className="input"
                    value={form.category}
                    placeholder={t('admin.lesson.categoryPlaceholder')}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">{t('admin.lesson.orderCol')}</label>
                  <input
                    className="input"
                    type="number"
                    value={form.order}
                    onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
                  />
                </div>
              </div>
              {createError && <p className="text-xs text-red-600">{createError}</p>}
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button className="btn-secondary text-sm" onClick={() => setOpenCreate(false)}>
                {t('common.cancel')}
              </button>
              <button className="btn-primary text-sm" disabled={creating} onClick={create}>
                {creating ? '…' : t('admin.lesson.create')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}