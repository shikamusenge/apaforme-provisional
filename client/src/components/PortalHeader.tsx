import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { studentApi } from '../api/student';
import { useI18n } from '../i18n';
import LanguageSwitcher from './LanguageSwitcher';
import type { PortalStudent } from '../api/types';

/** Top bar shared by every signed-in portal page: identity, nav, sign out. */
export default function PortalHeader() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [student, setStudent] = useState<PortalStudent | null>(null);

  useEffect(() => {
    studentApi
      .me()
      .then((res) => setStudent(res.data))
      .catch(() => {});
  }, []);

  const nav = [
    { to: '/portal', label: t('portal.dashboard'), icon: '🏠', end: true },
    { to: '/portal/shop', label: t('portal.shop'), icon: '🛒', end: false },
    { to: '/portal/results', label: t('portal.results'), icon: '📊', end: false },
    { to: '/portal/payments', label: t('portal.payments'), icon: '🧾', end: false },
  ];

  const logout = () => {
    studentApi.logout();
    navigate('/portal/login');
  };

  return (
    <header className="bg-slate-900 text-white sticky top-0 z-20">
      <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <Link to="/portal" className="flex items-center gap-2 shrink-0">
          <span className="h-7 w-7 rounded-lg bg-brand-600 flex items-center justify-center font-black text-sm">R</span>
          <span className="font-bold text-sm">Provisiona</span>
        </Link>

        <nav className="flex items-center gap-1">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  isActive ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {student && (
            <span className="hidden sm:flex items-center gap-2 text-xs text-slate-300">
              <span className="font-semibold text-white truncate max-w-[9rem]">
                {student.firstName} {student.lastName}
              </span>
              <span className="text-[10px] font-bold bg-slate-800 border border-slate-700 rounded-full px-2 py-0.5">
                {t('portal.trialCount').replace('{n}', String(student.purchasedTrials))}
              </span>
            </span>
          )}
          <LanguageSwitcher dark />
          <button onClick={logout} className="text-xs text-slate-400 hover:text-white">
            {t('portal.logout')}
          </button>
        </div>
      </div>
    </header>
  );
}
