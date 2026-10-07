import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { studentApi, type CheckoutInput } from '../../api/student';
import { useI18n } from '../../i18n';
import PortalHeader from '../../components/PortalHeader';
import Spinner from '../../components/Spinner';
import type { PaymentProvider, PortalShop as ShopData } from '../../api/types';

type Selection =
  | { kind: 'COURSE'; id: string; title: string; price: number }
  | { kind: 'TRIALS'; id: string; title: string; price: number };

const providerLabel = (p: PaymentProvider, t: (k: string) => string): string => {
  switch (p) {
    case 'MOMO_MTN':
      return t('portal.pay.mtn');
    case 'MOMO_AIRTEL':
      return t('portal.pay.airtel');
    case 'MOCK':
      return t('portal.pay.mock');
    case 'MANUAL':
      return t('portal.pay.manual');
    default:
      return p;
  }
};

/** Everything buyable: course unlocks and exam-trial packs, paid by the
 *  providers the server has switched on. */
export default function PortalShop() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [shop, setShop] = useState<ShopData | null>(null);
  const [error, setError] = useState('');

  // checkout modal
  const [selection, setSelection] = useState<Selection | null>(null);
  const [provider, setProvider] = useState<PaymentProvider | null>(null);
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [trials, setTrials] = useState(1);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    studentApi
      .shop(lang)
      .then((res) => setShop(res.data))
      .catch((e: Error) => setError(e.message));
  }, [lang]);

  const providers = shop?.providers ?? [];
  const activeProvider = useMemo(
    () => (provider && providers.includes(provider) ? provider : (providers[0] ?? null)),
    [provider, providers],
  );

  const open = (sel: Selection) => {
    setSelection(sel);
    setTrials(1);
    setPhone('');
    setNote('');
    setFormError('');
    setProvider(providers[0] ?? null);
  };

  const pay = async () => {
    if (!selection || !activeProvider) return;
    const input: CheckoutInput = {
      kind: selection.kind,
      provider: activeProvider,
      courseId: selection.kind === 'COURSE' ? selection.id : undefined,
      examId: selection.kind === 'TRIALS' ? selection.id : undefined,
      trials: selection.kind === 'TRIALS' ? trials : undefined,
      phoneNumber: activeProvider === 'MOMO_MTN' || activeProvider === 'MOMO_AIRTEL' ? phone.trim() : undefined,
      note: activeProvider === 'MANUAL' ? note.trim() : undefined,
    };
    setBusy(true);
    setFormError('');
    try {
      const res = await studentApi.checkout(input);
      navigate(`/portal/checkout/${res.data.id}`, { state: { instruction: res.checkout } });
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <PortalHeader />
      <main className="max-w-4xl mx-auto px-4 py-6">
        <div className="flex items-end justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">{t('portal.shop.title')}</h1>
            <p className="text-sm text-gray-500">{t('portal.shop.hint')}</p>
          </div>
          {shop && (
            <span className="text-xs font-bold text-brand-700 bg-brand-50 rounded-full px-3 py-1.5">
              {t('portal.trialCount').replace('{n}', String(shop.student.purchasedTrials))}
            </span>
          )}
        </div>

        {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}
        {!shop ? (
          <Spinner />
        ) : (
          <div className="space-y-6">
            {providers.length === 0 && (
              <div className="card p-6 text-center text-sm text-amber-700 bg-amber-50 border-amber-200">
                {t('portal.shop.noProviders')}
              </div>
            )}

            <section>
              <h2 className="text-sm font-bold text-gray-900 mb-1">{t('portal.shop.courses')}</h2>
              <p className="text-[11px] text-gray-500 mb-3">{t('portal.shop.coursesHint')}</p>
              {shop.courses.length === 0 ? (
                <div className="card p-6 text-center text-sm text-gray-500">{t('portal.shop.noCourses')}</div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {shop.courses.map((c) => (
                    <article key={c.id} className="card p-4 flex flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-gray-900 leading-snug min-w-0">{c.title}</h3>
                        <span className="shrink-0 text-sm font-black text-gray-900">
                          {c.priceRwf.toLocaleString()} RWF
                        </span>
                      </div>
                      {c.summary && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{c.summary}</p>}
                      <p className="text-[11px] text-gray-400 font-semibold mt-2">
                        {t('portal.lessonCount').replace('{n}', String(c.lessonCount))}
                      </p>
                      <div className="mt-auto pt-3">
                        {c.owned ? (
                          <span className="inline-block text-xs font-bold text-emerald-700 bg-emerald-50 rounded-full px-3 py-1.5">
                            ✓ {t('portal.owned')}
                          </span>
                        ) : (
                          <button
                            className="btn-primary text-sm w-full"
                            disabled={providers.length === 0}
                            onClick={() => open({ kind: 'COURSE', id: c.id, title: c.title, price: c.priceRwf })}
                          >
                            {t('portal.buy')}
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h2 className="text-sm font-bold text-gray-900 mb-1">{t('portal.shop.exams')}</h2>
              <p className="text-[11px] text-gray-500 mb-3">{t('portal.shop.examsHint')}</p>
              {shop.exams.length === 0 ? (
                <div className="card p-6 text-center text-sm text-gray-500">{t('portal.shop.noExams')}</div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {shop.exams.map((e) => (
                    <article key={e.id} className="card p-4 flex flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-gray-900 leading-snug min-w-0">{e.title}</h3>
                        <span className="shrink-0 text-sm font-black text-gray-900">
                          {e.priceRwf.toLocaleString()} RWF
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-400 font-semibold mt-2">
                        {e.numQuestions}Q · {e.timerMinutes}m · {t('portal.passMark')} {e.passPercent}%
                        {e.courseTitle ? ` · ${e.courseTitle}` : ''}
                      </p>
                      <p className="text-[11px] text-gray-500 mt-1">{t('portal.shop.trialsHint')}</p>
                      <div className="mt-auto pt-3">
                        <button
                          className="btn-primary text-sm w-full"
                          disabled={providers.length === 0}
                          onClick={() => open({ kind: 'TRIALS', id: e.id, title: e.title, price: e.priceRwf })}
                        >
                          {t('portal.shop.buyTrials')}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* ---------- checkout modal ---------- */}
      {selection && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="card w-full max-w-md p-5">
            <div className="flex items-start justify-between gap-3 mb-1">
              <h3 className="text-base font-bold text-gray-900">{selection.title}</h3>
              <button className="text-gray-400 hover:text-gray-600 text-xl leading-none" onClick={() => setSelection(null)}>
                ×
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-4">
              {selection.kind === 'TRIALS'
                ? t('portal.checkout.forTrials').replace('{price}', selection.price.toLocaleString())
                : t('portal.checkout.forCourse')}
            </p>

            {selection.kind === 'TRIALS' && (
              <div className="mb-3">
                <label className="label">{t('portal.checkout.trialsQty')}</label>
                <div className="flex items-center gap-2">
                  <input
                    className="input !w-20"
                    type="number"
                    min={1}
                    max={10}
                    value={trials}
                    onChange={(e) => setTrials(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                  />
                  <span className="text-sm font-bold text-gray-900">
                    = {(selection.price * trials).toLocaleString()} RWF
                  </span>
                </div>
              </div>
            )}

            <div className="mb-3">
              <label className="label">{t('portal.checkout.payWith')}</label>
              <div className="flex flex-wrap gap-2">
                {providers.map((p) => (
                  <button
                    key={p}
                    onClick={() => setProvider(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      activeProvider === p
                        ? 'bg-brand-600 text-white border-brand-600'
                        : 'bg-white text-gray-600 border-gray-200 hover:border-brand-300'
                    }`}
                  >
                    {providerLabel(p, t)}
                  </button>
                ))}
              </div>
            </div>

            {(activeProvider === 'MOMO_MTN' || activeProvider === 'MOMO_AIRTEL') && (
              <div className="mb-3">
                <label className="label">{t('portal.checkout.momoPhone')}</label>
                <input
                  className="input"
                  type="tel"
                  placeholder="078 123 4567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <p className="text-[10px] text-gray-400 mt-1">{t('portal.checkout.momoHint')}</p>
              </div>
            )}

            {activeProvider === 'MANUAL' && (
              <div className="mb-3">
                <label className="label">{t('portal.checkout.reference')}</label>
                <input
                  className="input"
                  placeholder={t('portal.checkout.referencePlaceholder')}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <p className="text-[10px] text-gray-400 mt-1">{t('portal.checkout.manualHint')}</p>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 mt-4">
              <span className="text-lg font-black text-gray-900">
                {(selection.price * (selection.kind === 'TRIALS' ? trials : 1)).toLocaleString()} RWF
              </span>
              <div className="flex gap-2">
                <button className="btn-secondary text-sm" onClick={() => setSelection(null)}>
                  {t('common.cancel')}
                </button>
                <button className="btn-primary text-sm" disabled={busy || !activeProvider} onClick={() => void pay()}>
                  {busy ? '…' : t('portal.checkout.pay')}
                </button>
              </div>
            </div>
            {formError && <p className="text-xs text-red-600 mt-2">{formError}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
