import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';

interface AdminPayment {
  id: string;
  kind: 'COURSE' | 'TRIALS';
  trials: number;
  amount: number;
  provider: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';
  phoneNumber: string | null;
  note: string | null;
  createdAt: string;
  paidAt: string | null;
  student: { id: string; name: string; phone: string | null } | null;
  courseTitle: string | null;
  examTitle: string | null;
}

const statusStyle = (s: AdminPayment['status']) =>
  s === 'SUCCESS'
    ? 'bg-emerald-50 text-emerald-700'
    : s === 'PENDING'
      ? 'bg-amber-50 text-amber-700'
      : 'bg-red-50 text-red-600';

/** Portal payments: confirm manual transfers and review gateway rows. */
export default function AdminPayments() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [rows, setRows] = useState<AdminPayment[] | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api.adminPayments(token, filter);
      setRows(res.data as AdminPayment[]);
      setPendingCount(res.pending);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRows((r) => r ?? []);
    }
  }, [token, filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (id: string, action: 'approve' | 'reject') => {
    const confirmMsg =
      action === 'approve' ? t('admin.payments.confirmApprove') : t('admin.payments.confirmReject');
    if (!window.confirm(confirmMsg)) return;
    setBusyId(id);
    setError('');
    try {
      if (action === 'approve') await api.approvePayment(token, id);
      else await api.rejectPayment(token, id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const label = (s: AdminPayment['status']) =>
    s === 'SUCCESS'
      ? t('portal.status.paid')
      : s === 'PENDING'
        ? t('portal.status.pending')
        : s === 'CANCELLED'
          ? t('portal.status.cancelled')
          : t('portal.status.failed');

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('admin.payments.title')}</h1>
          <p className="text-sm text-gray-500">{t('admin.payments.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          {pendingCount > 0 && (
            <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-3 py-1.5">
              {t('admin.payments.pendingCount').replace('{n}', String(pendingCount))}
            </span>
          )}
          <select className="input !w-44 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{t('admin.payments.allStatuses')}</option>
            <option value="PENDING">{t('portal.status.pending')}</option>
            <option value="SUCCESS">{t('portal.status.paid')}</option>
            <option value="FAILED">{t('portal.status.failed')}</option>
            <option value="CANCELLED">{t('portal.status.cancelled')}</option>
          </select>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}

      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <div className="card p-10 text-center text-sm text-gray-500">{t('admin.payments.empty')}</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">{t('admin.payments.student')}</th>
                <th className="px-4 py-3">{t('portal.payments.what')}</th>
                <th className="px-4 py-3 text-right">{t('portal.payments.amount')}</th>
                <th className="px-4 py-3">{t('admin.payments.method')}</th>
                <th className="px-4 py-3">{t('portal.payments.statusCol')}</th>
                <th className="px-4 py-3">{t('portal.payments.date')}</th>
                <th className="px-4 py-3 text-right">{t('admin.lesson.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-t border-gray-100">
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-gray-900">{p.student?.name ?? '—'}</span>
                    <p className="text-[10px] text-gray-400 font-mono">{p.student?.phone ?? ''}</p>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="text-gray-800">
                      {p.kind === 'COURSE'
                        ? p.courseTitle ?? '—'
                        : `${p.trials} × ${p.examTitle ?? t('portal.shop.trialPack')}`}
                    </span>
                    {p.note && <p className="text-[10px] text-gray-400 font-mono">{t('portal.checkout.reference')}: {p.note}</p>}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold text-gray-900">{p.amount.toLocaleString()} RWF</td>
                  <td className="px-4 py-2.5 text-xs text-gray-600">
                    {p.provider === 'MOMO_MTN'
                      ? t('portal.pay.mtn')
                      : p.provider === 'MOMO_AIRTEL'
                        ? t('portal.pay.airtel')
                        : p.provider === 'MANUAL'
                          ? t('portal.pay.manual')
                          : t('portal.pay.mock')}
                    {p.phoneNumber && <p className="text-[10px] text-gray-400 font-mono">{p.phoneNumber}</p>}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`text-[11px] font-bold rounded-full px-2.5 py-0.5 ${statusStyle(p.status)}`}>
                      {label(p.status)}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-gray-400">{new Date(p.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      {p.status === 'PENDING' && (
                        <>
                          <button
                            className="btn-secondary !px-2 !py-1 text-xs"
                            disabled={busyId === p.id}
                            onClick={() => void decide(p.id, 'approve')}
                          >
                            {t('admin.payments.approve')}
                          </button>
                          <button
                            className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                            disabled={busyId === p.id}
                            onClick={() => void decide(p.id, 'reject')}
                          >
                            {t('admin.payments.reject')}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
