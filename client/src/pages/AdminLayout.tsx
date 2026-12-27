import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import { io } from 'socket.io-client';
import LanguageSwitcher from '../components/LanguageSwitcher';

export default function AdminLayout() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const token = localStorage.getItem('adminToken');
  const [adminName, setAdminName] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(Boolean(token));
  const [liveDot, setLiveDot] = useState(false);

  useEffect(() => {
    if (!token) { setChecking(false); return; }
    let active = true;
    api.adminMe(token)
      .then((res) => {
        if (!active) return;
        const a = res.admin as { name?: string; username: string };
        setAdminName(a.name || a.username);
        setAuthorized(true);
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem('adminToken');
      })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (!token || !authorized) return;
    const s = io('/', { auth: { token } });
    s.on('connect', () => setLiveDot(true));
    s.on('disconnect', () => setLiveDot(false));
    s.on('admin:refresh', () => window.dispatchEvent(new Event('admin:refresh')));
    return () => {
      s.disconnect();
    };
  }, [token, authorized]);

  if (!token) return <Navigate to="/admin/login" replace />;
  if (checking) return <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-600">Checking your access…</div>;
  if (!authorized) return <Navigate to="/admin/login" replace />;

  const nav = [
    { to: '/admin/dashboard', label: t('admin.dashboard'), icon: '◫' },
    { to: '/admin/analytics', label: t('admin.analytics.title'), icon: '📊' },
    { to: '/admin/candidates', label: t('admin.candidates'), icon: '👤' },
    { to: '/admin/pcs', label: t('admin.pcs'), icon: '🖥' },
    { to: '/admin/questions', label: t('admin.questions'), icon: '❓' },
    { to: '/admin/exams', label: t('admin.exams'), icon: '📝' },
    { to: '/admin/lessons', label: t('admin.lesson.nav'), icon: '🎓' },
    { to: '/admin/courses', label: t('admin.course.nav'), icon: '📚' },
    { to: '/admin/payments', label: t('admin.payments.title'), icon: '💳' },
    { to: '/admin/users', label: t('admin.nav.users'), icon: '🛡' },
  ];

  const logout = () => {
    localStorage.removeItem('adminToken');
    navigate('/admin/login');
  };

  return (
    <div className="min-h-screen bg-slate-100 flex">
      {/* Sidebar */}
      <aside className="w-56 bg-slate-900 text-white flex flex-col shrink-0">
        <div className="px-4 py-5 border-b border-slate-700">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center font-black">R</div>
            <div>
              <p className="font-bold leading-tight">Provisiona</p>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider">{t('admin.title')}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 py-3">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                  isActive ? 'bg-brand-600 text-white font-semibold' : 'text-slate-300 hover:bg-slate-800'
                }`
              }
            >
              <span className="w-5 text-center">{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="px-4 py-4 border-t border-slate-700 text-sm">
          <LanguageSwitcher dark className="!mb-4" />
          <div className="flex items-center gap-2 mb-3">
            <span className={`h-2 w-2 rounded-full ${liveDot ? 'bg-emerald-400' : 'bg-red-400'}`} />
            <span className="text-slate-300">{liveDot ? 'Live' : 'Offline'}</span>
          </div>
          <p className="text-slate-300 font-medium truncate">{adminName}</p>
          <button onClick={logout} className="text-slate-400 hover:text-white text-xs mt-1">
            {t('admin.logout')} →
          </button>
        </div>
      </aside>

      {/* Content */}
      <main className="flex-1 min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
