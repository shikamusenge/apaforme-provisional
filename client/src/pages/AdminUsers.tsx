import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';

interface AdminUser {
  id: string;
  username: string;
  name?: string | null;
  lang: string;
  createdAt?: string;
  isSelf?: boolean;
}

const emptyForm = { username: '', password: '', name: '', lang: 'EN' as 'KI' | 'EN' | 'FR' };

export default function AdminUsers() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [rows, setRows] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.adminUsers(token);
      setRows(res.data as AdminUser[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (u: AdminUser) => {
    setEditing(u);
    setForm({ username: u.username, password: '', name: u.name ?? '', lang: (u.lang as 'KI' | 'EN' | 'FR') || 'EN' });
    setModalOpen(true);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        username: form.username.trim(),
        name: form.name.trim() || null,
        lang: form.lang,
      };
      if (form.password) payload.password = form.password;
      if (editing) await api.updateAdminUser(token, editing.id, payload);
      else await api.createAdminUser(token, { ...payload, password: form.password });
      setModalOpen(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (u: AdminUser) => {
    if (!window.confirm(t('admin.users.deleteConfirm').replace('{name}', u.username))) return;
    try {
      await api.deleteAdminUser(token, u.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const canSave =
    form.username.trim().length >= 3 &&
    (!!editing || form.password.length >= 6) &&
    (!saving && !!form.username.trim());

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('admin.users.title')}</h1>
          <p className="text-sm text-gray-500">{t('admin.users.subtitle')}</p>
        </div>
        <button className="btn-primary" onClick={openCreate}>+ {t('common.add')}</button>
      </div>

      {error && <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      {loading ? (
        <Spinner label={t('common.loading')} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-500 border-b border-gray-200">
                <th className="px-4 py-3">{t('admin.users.username')}</th>
                <th className="px-4 py-3">{t('admin.users.name')}</th>
                <th className="px-4 py-3">{t('admin.users.lang')}</th>
                <th className="px-4 py-3">{t('admin.users.created')}</th>
                <th className="px-4 py-3 text-right">{t('admin.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-gray-800">{u.username}</span>
                    {u.isSelf && (
                      <span className="ml-2 text-[10px] font-bold uppercase bg-brand-100 text-brand-700 px-2 py-0.5 rounded-full">
                        {t('admin.users.you')}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">{u.name || <span className="text-gray-300">—</span>}</td>
                  <td className="px-4 py-2.5">
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{u.lang}</span>
                  </td>
                  <td className="px-4 py-2.5 text-gray-500 text-xs">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => openEdit(u)}>{t('common.edit')}</button>
                    <button
                      className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                      onClick={() => void remove(u)}
                      disabled={!!u.isSelf}
                    >
                      {t('common.delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setModalOpen(false)}>
          <div className="bg-white rounded-xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              {editing ? `${t('common.edit')} · ${editing.username}` : `+ ${t('common.add')} ${t('admin.users.title')}`}
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="label">{t('admin.users.username')}</label>
                <input
                  className="input"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>
              <div className="col-span-2">
                <label className="label">{t('admin.users.password')}</label>
                <input
                  className="input"
                  type="text"
                  placeholder={editing ? t('admin.users.passwordKeep') : ''}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                {!editing && <p className="text-[10px] text-gray-400 mt-1">{t('admin.users.passwordHint')}</p>}
              </div>
              <div className="col-span-2">
                <label className="label">{t('admin.users.name')}</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label className="label">{t('admin.users.lang')}</label>
                <select className="input" value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value as 'KI' | 'EN' | 'FR' })}>
                  <option value="KI">Kinyarwanda</option>
                  <option value="EN">English</option>
                  <option value="FR">Français</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button className="btn-secondary" onClick={() => setModalOpen(false)}>{t('common.cancel')}</button>
              <button className="btn-primary" onClick={() => void save()} disabled={!canSave}>
                {saving ? t('common.loading') : t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
