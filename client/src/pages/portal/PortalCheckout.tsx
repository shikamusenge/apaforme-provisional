import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { studentApi } from '../../api/student';
import { useI18n } from '../../i18n';
import PortalHeader from '../../components/PortalHeader';
import Spinner from '../../components/Spinner';
import type { CheckoutInstruction, PortalPayment, PortalStudent } from '../../api/types';

/** Tracks one payment after checkout: polls the server, drives the demo
 *  gateway, and shows the entitlement once the money lands. */
export default function PortalCheckout() {
  const { t } = useI18n();
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [payment, setPayment] = useState<PortalPayment | null>(null);
  const [student, setStudent] = useState<PortalStudent | null>(null);
  const instruction =
    (location.state as { instruction?: CheckoutInstruction } | null)?.instruction ?? null;
  const [error, setError] = useState('');
  const [simBusy, setSimBusy] = useState(false);
  const timer = useRef<number | null>(null);

  const load = async () => {
    try {
      const res = await studentApi.payment(id!, 'EN');
      setPayment(res.data);
      setStudent(res.student);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // keep polling while the payment can still change on its own (gateway push,
  // admin approving a manual transfer)
  useEffect(() => {
    if (!payment || payment.status !== 'PENDING') return;
    timer.current = window.setInterval(() => void load(), 3000);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payment?.status, payment?.provider, id]);

  const simulate = async (outcome: 'SUCCESS' | 'FAILED') => {
    setSimBusy(true);
    try {
      const res = await studentApi.simulate(id!, outcome);
      setPayment(res.data);
      setStudent(res.student);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSimBusy(false);
    }
  };

  const providerName =
    payment?.provider === 'MOMO_MTN'
      ? t('portal.pay.mtn')
      : payment?.provider === 'MOMO_AIRTEL'
        ? t('portal.pay.airtel')
        : payment?.provider === 'MANUAL'
          ? t('portal.pay.manual')
          : t('portal.pay.mock');

  return (
    <div className="min-h-screen bg-slate-100">
      <PortalHeader />
      <main className="max-w-lg mx-auto px-4 py-8">
        <Link to="/portal/shop" className="text-xs text-gray-400 hover:text-gray-600">
          ← {t('portal.shop.title')}
        </Link>

        <div className="card p-6 mt-3">
          <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">{t('portal.checkout.title')}</p>

          {error && <div className="mt-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}
          {!payment ? (
            <div className="mt-4">
              <Spinner />
            </div>
          ) : (
            <>
              <h1 className="text-lg font-bold text-gray-900 mt-1">
                {payment.kind === 'COURSE' ? payment.courseTitle : t('portal.shop.trialPack')}
              </h1>
              <div className="flex items-center justify-between mt-2">
                <span className="text-2xl font-black text-gray-900">
                  {payment.amount.toLocaleString()} {payment.currency}
                </span>
                <span className="text-xs font-semibold text-gray-500">{providerName}</span>
              </div>

              {payment.kind === 'TRIALS' && payment.trials > 0 && (
                <p className="text-xs text-gray-500 mt-1">
                  {t('portal.checkout.trialsQty')}: {payment.trials}
                </p>
              )}

              {/* ------------ status ------------ */}
              <div className="mt-5">
                {payment.status === 'PENDING' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <div className="flex items-center gap-2 text-amber-800 font-semibold text-sm">
                      <span className="h-4 w-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
                      {t('portal.checkout.pending')}
                    </div>

                    {(payment.provider === 'MOMO_MTN' || payment.provider === 'MOMO_AIRTEL') && (
                      <p className="text-xs text-amber-700 mt-2">{t('portal.checkout.momoPrompt')}</p>
                    )}

                    {payment.provider === 'MANUAL' && (
                      <div className="text-xs text-amber-700 mt-2 space-y-1">
                        <p>{t('portal.checkout.manualWait')}</p>
                        {payment.note && (
                          <p>
                            {t('portal.checkout.reference')}: <span className="font-mono font-bold">{payment.note}</span>
                          </p>
                        )}
                      </div>
                    )}

                    {payment.provider === 'MOCK' && (
                      <div className="mt-3">
                        <p className="text-xs text-amber-700 mb-2">{t('portal.checkout.mockHint')}</p>
                        <div className="flex gap-2">
                          <button
                            className="btn-primary text-xs !py-1.5"
                            disabled={simBusy}
                            onClick={() => void simulate('SUCCESS')}
                          >
                            ✓ {t('portal.checkout.simulateSuccess')}
                          </button>
                          <button
                            className="btn-secondary text-xs !py-1.5"
                            disabled={simBusy}
                            onClick={() => void simulate('FAILED')}
                          >
                            ✗ {t('portal.checkout.simulateFail')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {payment.status === 'SUCCESS' && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                    <p className="text-sm font-bold text-emerald-800">✓ {t('portal.checkout.success')}</p>
                    <p className="text-xs text-emerald-700 mt-1">
                      {payment.kind === 'COURSE'
                        ? t('portal.checkout.successCourse')
                        : t('portal.checkout.successTrials').replace('{n}', String(student?.purchasedTrials ?? payment.trials))}
                    </p>
                    <div className="flex gap-2 mt-3">
                      <button className="btn-primary text-xs !py-1.5" onClick={() => navigate('/portal')}>
                        {t('portal.dashboard')}
                      </button>
                      <button className="btn-secondary text-xs !py-1.5" onClick={() => navigate('/portal/shop')}>
                        {t('portal.shop.open')}
                      </button>
                    </div>
                  </div>
                )}

                {(payment.status === 'FAILED' || payment.status === 'CANCELLED') && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                    <p className="text-sm font-bold text-red-700">✗ {t('portal.checkout.failed')}</p>
                    <p className="text-xs text-red-600 mt-1">{t('portal.checkout.failedHint')}</p>
                    <button className="btn-secondary text-xs !py-1.5 mt-3" onClick={() => navigate('/portal/shop')}>
                      {t('portal.checkout.tryAgain')}
                    </button>
                  </div>
                )}
              </div>

              {instruction?.message && payment.status === 'PENDING' && (
                <p className="text-[11px] text-gray-400 mt-3">{instruction.message}</p>
              )}

              <div className="flex items-center justify-between text-[11px] text-gray-400 mt-4 pt-3 border-t border-gray-100">
                <span className="font-mono">#{payment.id.slice(-8)}</span>
                <button className="hover:text-gray-600" onClick={() => void load()}>
                  ↻ {t('common.retry')}
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
