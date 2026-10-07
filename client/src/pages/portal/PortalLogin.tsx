import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { studentApi, rememberStudent } from '../../api/student';
import { useI18n } from '../../i18n';
import LanguageSwitcher from '../../components/LanguageSwitcher';

/** Phone + password sign-in for the student portal. */
export default function PortalLogin() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await studentApi.login(phone.trim(), password);
      rememberStudent(res.token);
      navigate('/portal', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <div className="flex justify-end p-4">
        <LanguageSwitcher />
      </div>
      <div className="flex-1 flex items-start justify-center px-4 pb-16">
        <div className="card w-full max-w-md p-6 mt-6">
          <div className="flex items-center gap-2 mb-1">
            <span className="h-8 w-8 rounded-lg bg-brand-600 text-white flex items-center justify-center font-black">R</span>
            <h1 className="text-lg font-bold text-gray-900">{t('portal.login.title')}</h1>
          </div>
          <p className="text-sm text-gray-500 mb-5">{t('portal.login.hint')}</p>

          <form onSubmit={submit} className="space-y-3">
            <div>
              <label className="label">{t('portal.field.phone')}</label>
              <input
                className="input"
                type="tel"
                autoComplete="tel"
                placeholder="078 123 4567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="label">{t('portal.field.password')}</label>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <button className="btn-primary w-full text-sm" disabled={busy}>
              {busy ? '…' : t('portal.login.submit')}
            </button>
          </form>

          <p className="text-xs text-gray-500 mt-4 text-center">
            {t('portal.login.noAccount')}{' '}
            <Link to="/portal/register" className="font-semibold text-brand-700 hover:underline">
              {t('portal.register.title')}
            </Link>
          </p>
          <p className="text-xs text-gray-400 mt-3 text-center">
            <Link to="/pc" className="hover:underline">
              {t('portal.toStation')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
