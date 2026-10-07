import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { studentApi, rememberStudent } from '../../api/student';
import { useI18n } from '../../i18n';
import LanguageSwitcher from '../../components/LanguageSwitcher';

/** Self-registration: phone + password plus the identity the centre knows you by. */
export default function PortalRegister() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    phone: '',
    password: '',
    password2: '',
    firstName: '',
    lastName: '',
    middleName: '',
    nationalId: '',
    preferredLang: 'KI' as 'KI' | 'EN' | 'FR',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.password2) {
      setError(t('portal.register.passwordsDiffer'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await studentApi.register({
        phone: form.phone.trim(),
        password: form.password,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        middleName: form.middleName.trim() || null,
        nationalId: form.nationalId.trim(),
        preferredLang: form.preferredLang,
      });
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
        <div className="card w-full max-w-md p-6 mt-4">
          <h1 className="text-lg font-bold text-gray-900 mb-1">{t('portal.register.title')}</h1>
          <p className="text-sm text-gray-500 mb-5">{t('portal.register.hint')}</p>

          <form onSubmit={submit} className="space-y-3">
            <div>
              <label className="label">{t('portal.field.phone')}</label>
              <input
                className="input"
                type="tel"
                autoComplete="tel"
                placeholder="078 123 4567"
                value={form.phone}
                onChange={set('phone')}
                required
              />
              <p className="text-[10px] text-gray-400 mt-1">{t('portal.field.phoneHint')}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">{t('portal.field.firstName')}</label>
                <input className="input" value={form.firstName} onChange={set('firstName')} required />
              </div>
              <div>
                <label className="label">{t('portal.field.lastName')}</label>
                <input className="input" value={form.lastName} onChange={set('lastName')} required />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">{t('portal.field.middleName')}</label>
                <input className="input" value={form.middleName} onChange={set('middleName')} />
              </div>
              <div>
                <label className="label">{t('portal.field.nationalId')}</label>
                <input className="input" value={form.nationalId} onChange={set('nationalId')} required />
              </div>
            </div>

            <div>
              <label className="label">{t('portal.field.lang')}</label>
              <select className="input" value={form.preferredLang} onChange={set('preferredLang')}>
                <option value="KI">Kinyarwanda</option>
                <option value="EN">English</option>
                <option value="FR">Français</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">{t('portal.field.password')}</label>
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  value={form.password}
                  onChange={set('password')}
                  required
                />
              </div>
              <div>
                <label className="label">{t('portal.field.passwordAgain')}</label>
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  value={form.password2}
                  onChange={set('password2')}
                  required
                />
              </div>
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <button className="btn-primary w-full text-sm" disabled={busy}>
              {busy ? '…' : t('portal.register.submit')}
            </button>
          </form>

          <p className="text-xs text-gray-500 mt-4 text-center">
            {t('portal.login.haveAccount')}{' '}
            <Link to="/portal/login" className="font-semibold text-brand-700 hover:underline">
              {t('portal.login.title')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
