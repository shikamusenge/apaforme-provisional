import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import { useI18n } from '../../i18n';
import PortalHeader from '../../components/PortalHeader';
import Spinner from '../../components/Spinner';
import type { PortalPayment } from '../../api/types';

const statusStyle = (s: PortalPayment['status']) =>
  s === 'SUCCESS'
    ? 'bg-emerald-50 text-emerald-700'
    : s === 'PENDING'
      ? 'bg-amber-50 text-amber-700'
      : 'bg-red-50 text-red-600';

/** The student's payment history with live status badges. */
export default function PortalPayments() {
  const { t, lang } = useI18n();
  const [payments, setPayments] = useState<PortalPayment[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    studentApi
      .payments(lang)
      .then((res) => setPayments(res.data))
      .catch((e: Error) => setError(e.message));
  }, [lang]);

  const statusLabel = (s: PortalPayment['status']) =>
    s === 'SUCCESS'
      ? t('portal.status.paid')
      : s === 'PENDING'
        ? t('portal.status.pending')
        : s === 'CANCELLED'
          ? t('portal.status.cancelled')
          : t('portal.status.failed');

  return (
    <div className="min-h-screen bg-slate-100">
      <PortalHeader />
      <main className="max-w-3xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">{t('portal.payments')}</h1>
            <p className="text-sm text-gray-500">{t('portal.paymentsHint')}</p>
          </div>
          <Link to="/portal/shop" className="btn-secondary text-sm">
            {t('portal.shop.open')}
          </Link>
        </div>

        {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}
        {!payments ? (
          <Spinner />
        ) : payments.length === 0 ? (
          <div className="card p-10 text-center text-sm text-gray-500">
            {t('portal.payments.empty')}{' '}
            <Link to="/portal/shop" className="text-brand-700 font-semibold hover:underline">
              {t('portal.shop.open')}
            </Link>
          </div>
        ) : (
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">{t('portal.payments.what')}</th>
                  <th className="px-4 py-3">{t('portal.payments.method')}</th>
                  <th className="px-4 py-3 text-right">{t('portal.payments.amount')}</th>
                  <th className="px-4 py-3">{t('portal.payments.statusCol')}</th>
                  <th className="px-4 py-3">{t('portal.payments.date')}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-t border-gray-100">
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-gray-900">
                        {p.kind === 'COURSE' ? p.courseTitle : `${p.trials} × ${p.examTitle ?? t('portal.shop.trialPack')}`}
                      </span>
                      <p className="text-[10px] text-gray-400">
                        {p.kind === 'COURSE' ? t('portal.kind.course') : t('portal.kind.trials')}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 text-xs">
                      {p.provider === 'MOMO_MTN'
                        ? t('portal.pay.mtn')
                        : p.provider === 'MOMO_AIRTEL'
                          ? t('portal.pay.airtel')
                          : p.provider === 'MANUAL'
                            ? t('portal.pay.manual')
                            : t('portal.pay.mock')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-900">
                      {p.amount.toLocaleString()} {p.currency}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`text-[11px] font-bold rounded-full px-2.5 py-0.5 ${statusStyle(p.status)}`}>
                        {statusLabel(p.status)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-400">
                      {new Date(p.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
