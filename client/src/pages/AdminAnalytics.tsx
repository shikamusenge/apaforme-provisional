import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type { AnalyticsData, AnalyticsKpis } from '../api/types';

const RANGES = [7, 14, 30, 90];

export default function AdminAnalytics() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminAnalytics(token, days);
      setData(res.data);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, days]);

  useEffect(() => {
    void load();
  }, [load]);

  const k = data?.kpis;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-900">{t('admin.analytics.title')}</h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg overflow-hidden border border-gray-200">
            {RANGES.map((r) => (
              <button
                key={r}
                onClick={() => setDays(r)}
                className={`px-3 py-1.5 text-xs font-semibold ${
                  days === r ? 'bg-brand-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                {r}d
              </button>
            ))}
          </div>
          <button className="btn-secondary" onClick={() => void load()} disabled={loading}>
            ↻ {t('admin.refresh')}
          </button>
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
      )}

      {loading && !data ? (
        <Spinner label={t('common.loading')} />
      ) : k ? (
        <>
          <KpiSection k={k} t={t} />
          {data && <TrendChart data={data} t={t} />}
          {data && <ExamTable data={data} t={t} />}
          {data && <CourseTable data={data} t={t} />}
          {data && <PcTable data={data} t={t} />}
        </>
      ) : null}
    </div>
  );
}

function KpiSection({ k, t }: { k: AnalyticsKpis; t: (key: string) => string }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
      <Kpi label={t('admin.candidates')} value={k.candidates.total} color="text-slate-800" sub={`${k.candidates.active} ${t('admin.analytics.active')} · ${k.candidates.blocked} ${t('admin.analytics.blocked')}`} />
      <Kpi label={t('admin.pcs')} value={k.pcs.total} color="text-brand-600" sub={`${k.pcs.busy} ${t('common.busy')}`} />
      <Kpi label={t('admin.course.nav')} value={k.courses.total} color="text-violet-600" sub={`${k.courses.published} ${t('admin.analytics.published')}`} />
      <Kpi label={t('admin.exams')} value={k.exams.total} color="text-amber-600" sub={`${k.exams.active} ${t('admin.analytics.active')}`} />
      <Kpi label={t('admin.analytics.attempts')} value={k.results.attempts} color="text-slate-800" sub={`${k.sessions.finished} ${t('admin.analytics.finished')}`} />
      <Kpi label={t('admin.analytics.certificates')} value={k.certificates} color="text-emerald-600" sub={t('admin.analytics.awarded')} />

      <Kpi label={t('admin.analytics.passRate')} value={k.results.passRate} suffix="%" color="text-emerald-600" sub={`${k.results.passed}/${k.results.attempts} ${t('admin.analytics.passed')}`} />
      <Kpi label={t('admin.analytics.avgScore')} value={k.results.avgScore} suffix="%" color="text-brand-600" sub={t('admin.analytics.ofAttempts')} />
      <Kpi label={t('admin.analytics.bestScore')} value={k.results.bestScore} suffix="%" color="text-violet-600" sub={t('admin.analytics.ofAttempts')} />
      <Kpi label={t('admin.payments.title')} value={k.payments.count} color="text-slate-800" sub={`${k.payments.revenue.toLocaleString()} RWF`} />
      <Kpi label={t('admin.analytics.sessions')} value={k.sessions.total} color="text-slate-800" sub={`${k.sessions.started} ${t('admin.analytics.running')}`} />
      <Kpi label={t('admin.analytics.lessonsCompleted')} value={k.lessons.completed} color="text-emerald-600" sub={t('admin.analytics.byStudents')} />
    </div>
  );
}

function Kpi({ label, value, suffix = '', color, sub }: { label: string; value: number; suffix?: string; color: string; sub: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-gray-500 uppercase tracking-wide truncate">{label}</p>
      <p className={`text-3xl font-black ${color}`}>
        {value.toLocaleString()}
        {suffix}
      </p>
      <p className="text-[10px] text-gray-400 truncate">{sub}</p>
    </div>
  );
}

function TrendChart({ data, t }: { data: AnalyticsData; t: (key: string) => string }) {
  const max = Math.max(1, ...data.trend.map((p) => p.attempts));
  const totalAttempts = data.trend.reduce((a, p) => a + p.attempts, 0);
  const totalPassed = data.trend.reduce((a, p) => a + p.passed, 0);
  return (
    <div className="card p-5 mb-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-bold text-gray-900">{t('admin.analytics.trend')}</h2>
        <p className="text-xs text-gray-500">
          {totalAttempts} {t('admin.analytics.attempts')} · {totalAttempts ? Math.round((totalPassed / totalAttempts) * 100) : 0}%{' '}
          {t('admin.analytics.passRate')}
        </p>
      </div>
      {totalAttempts === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">{t('admin.analytics.empty')}</p>
      ) : (
        <div className="flex items-end gap-1 h-40">
          {data.trend.map((p) => {
            const h = (p.attempts / max) * 100;
            const passH = p.attempts ? (p.passed / p.attempts) * 100 : 0;
            return (
              <div
                key={p.date}
                className="group flex-1 flex flex-col justify-end items-center h-full"
                title={`${p.date} · ${p.attempts} ${t('admin.analytics.attempts')} · ${p.passRate}%`}
              >
                <span className="text-[9px] text-gray-400 opacity-0 group-hover:opacity-100">{p.attempts || ''}</span>
                <div className="w-full bg-brand-200 rounded-t relative" style={{ height: `${Math.max(p.attempts ? 4 : 0, h)}%` }}>
                  <div className="absolute bottom-0 left-0 right-0 bg-emerald-500 rounded-t" style={{ height: `${passH}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {totalAttempts > 0 && (
        <div className="flex justify-between text-[10px] text-gray-400 mt-2">
          <span>{data.trend[0]?.date}</span>
          <span>{data.trend[data.trend.length - 1]?.date}</span>
        </div>
      )}
    </div>
  );
}

function ExamTable({ data, t }: { data: AnalyticsData; t: (key: string) => string }) {
  const rows = data.examPerformance.filter((r) => r.attempts > 0);
  return (
    <div className="card overflow-x-auto mb-6">
      <div className="px-5 py-4 border-b border-gray-100">
        <h2 className="font-bold text-gray-900">{t('admin.analytics.examPerformance')}</h2>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">{t('admin.analytics.empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500 border-b border-gray-200">
              <th className="px-4 py-2">#</th>
              <th className="px-4 py-2">{t('admin.analytics.colExam')}</th>
              <th className="px-4 py-2">{t('admin.analytics.colCourse')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colAttempts')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colCandidates')}</th>
              <th className="px-4 py-2">{t('admin.analytics.colPassRate')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colAvg')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colBest')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-b border-gray-100 last:border-0">
                <td className="px-4 py-2.5 text-gray-400">{i + 1}</td>
                <td className="px-4 py-2.5">
                  <span className="font-semibold text-gray-800">{r.title}</span>
                  {r.isFinal && (
                    <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 uppercase">
                      {t('admin.exam.finalBadge')}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-gray-500">{r.courseTitle ?? '—'}</td>
                <td className="px-4 py-2.5 text-right font-semibold">{r.attempts}</td>
                <td className="px-4 py-2.5 text-right">{r.candidates}</td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div className={`h-full ${r.passRate >= r.passPercent ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${r.passRate}%` }} />
                    </div>
                    <span className="text-xs font-semibold text-gray-600">{r.passRate}%</span>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-right">{r.avgScore}%</td>
                <td className="px-4 py-2.5 text-right">{r.bestScore}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function CourseTable({ data, t }: { data: AnalyticsData; t: (key: string) => string }) {
  const rows = data.coursePerformance.filter((r) => r.enrolled > 0 || r.attempts > 0 || r.certificates > 0);
  return (
    <div className="card overflow-x-auto mb-6">
      <div className="px-5 py-4 border-b border-gray-100">
        <h2 className="font-bold text-gray-900">{t('admin.analytics.coursePerformance')}</h2>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">{t('admin.analytics.empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500 border-b border-gray-200">
              <th className="px-4 py-2">{t('admin.analytics.colCourse')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colEnrolled')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colAttempts')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colPassRate')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colAvg')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colCerts')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-100 last:border-0">
                <td className="px-4 py-2.5">
                  <span className="font-semibold text-gray-800">{r.title}</span>
                  <span className="ml-2 text-[10px] text-gray-400">{r.code}</span>
                </td>
                <td className="px-4 py-2.5 text-right">{r.enrolled}</td>
                <td className="px-4 py-2.5 text-right">{r.attempts}</td>
                <td className="px-4 py-2.5 text-right">{r.attempts ? `${r.passRate}%` : '—'}</td>
                <td className="px-4 py-2.5 text-right">{r.attempts ? `${r.avgScore}%` : '—'}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-emerald-600">{r.certificates}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function PcTable({ data, t }: { data: AnalyticsData; t: (key: string) => string }) {
  const rows = data.pcUtilization;
  return (
    <div className="card overflow-x-auto">
      <div className="px-5 py-4 border-b border-gray-100">
        <h2 className="font-bold text-gray-900">{t('admin.analytics.pcUtilization')}</h2>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">{t('admin.analytics.empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500 border-b border-gray-200">
              <th className="px-4 py-2">{t('admin.pcs')}</th>
              <th className="px-4 py-2">{t('admin.analytics.colStatus')}</th>
              <th className="px-4 py-2 text-right">{t('admin.analytics.colSessions')}</th>
              <th className="px-4 py-2">{t('admin.analytics.colCandidate')}</th>
              <th className="px-4 py-2">{t('admin.analytics.colLastActive')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-100 last:border-0">
                <td className="px-4 py-2.5">
                  <span className="font-mono font-semibold text-gray-800">{r.code}</span>
                  {r.name && <span className="ml-2 text-xs text-gray-400">{r.name}</span>}
                </td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${r.status === 'BUSY' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                    {r.status === 'BUSY' ? t('common.busy') : t('common.free')}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right font-semibold">{r.sessions}</td>
                <td className="px-4 py-2.5 text-gray-600">{r.candidateName ?? '—'}</td>
                <td className="px-4 py-2.5 text-gray-500 text-xs">{r.lastActiveAt ? new Date(r.lastActiveAt).toLocaleString() : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
