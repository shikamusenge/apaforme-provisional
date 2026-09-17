import { useState, type FormEvent } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import LanguageSwitcher from '../components/LanguageSwitcher';

export default function AdminLogin() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (localStorage.getItem('adminToken')) return <Navigate to="/admin/dashboard" replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.adminLogin(username, password);
      localStorage.setItem('adminToken', res.token);
      navigate('/admin/dashboard');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-800 via-slate-700 to-brand-900 p-4">
      <div className="w-full max-w-sm">
        <LanguageSwitcher dark />
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          <div className="text-center mb-6">
            <div className="mx-auto h-12 w-12 rounded-xl bg-brand-600 flex items-center justify-center mb-3 text-white">
              <span className="text-xl font-bold">R</span>
            </div>
            <h1 className="text-xl font-bold text-gray-900">{t('admin.login.title')}</h1>
          </div>
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="label">{t('admin.username')}</label>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
            </div>
            <div>
              <label className="label">{t('admin.password')}</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
            <button className="btn-primary w-full py-3" disabled={busy || !username || !password}>
              {busy ? t('common.loading') : t('admin.login.button')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}