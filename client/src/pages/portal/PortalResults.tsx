import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentApi } from '../../api/student';
import { useI18n } from '../../i18n';
import PortalHeader from '../../components/PortalHeader';
import Spinner from '../../components/Spinner';
import type { PortalCertificate, PortalExamResult } from '../../api/types';

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString();
}

function certSerial(serial: string): string {
  return serial.length > 20 ? `${serial.slice(0, 8)}…${serial.slice(-8)}` : serial;
}

/** The student's own exam record: every attempt plus earned certificates. */
export default function PortalResults() {
  const { t } = useI18n();
  const [exams, setExams] = useState<PortalExamResult[] | null>(null);
  const [certs, setCerts] = useState<PortalCertificate[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    studentApi
      .results()
      .then((res) => {
        setExams(res.data.exams);
        setCerts(res.data.certificates);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div className="min-h-screen bg-slate-100">
      <PortalHeader />
      <main className="max-w-3xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">{t('portal.results')}</h1>
            <p className="text-sm text-gray-500">{t('portal.resultsHint')}</p>
          </div>
          <div className="flex gap-2">
            <Link to="/portal" className="btn-secondary text-sm">
              {t('common.back')}
            </Link>
            <Link to="/portal/shop" className="btn-primary text-sm">
              {t('portal.shop.open')}
            </Link>
          </div>
        </div>

        {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}

        {certs.length > 0 && (
          <section className="mb-6">
            <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-2">{t('portal.results.certs')}</h2>
            <div className="space-y-2">
              {certs.map((c) => (
                <div key={c.id} className="card p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="h-10 w-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-lg">🏅</span>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{c.courseCode}</p>
                      <p className="text-xs text-gray-500 font-mono">{certSerial(c.serial)} · {fmtDate(c.awardedAt)}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 rounded-full px-2.5 py-1">
                    {c.scorePercent}%
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-2">{t('portal.results.exams')}</h2>
          {!exams ? (
            <Spinner />
          ) : exams.length === 0 ? (
            <div className="card p-10 text-center text-sm text-gray-500">{t('portal.results.empty')}</div>
          ) : (
            <div className="space-y-2">
              {exams.map((r) => (
                <div key={r.id} className="card p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{r.examTitle}</p>
                    <p className="text-xs text-gray-500">{r.correctCount}/{r.totalQuestions} · {fmtDate(r.awardedAt)}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs font-bold rounded-full px-2.5 py-1 ${r.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                      {r.passed ? t('learn.passed').replace('{n}', String(r.scorePercent)) : `${r.scorePercent}%`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}