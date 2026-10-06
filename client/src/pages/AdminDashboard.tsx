import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import AssignModal from '../components/AssignModal';
import type { MonitorPc, MonitorSummary } from '../api/types';

interface MonitorData {
  summary: MonitorSummary;
  grid: MonitorPc[];
}

export default function AdminDashboard() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [data, setData] = useState<MonitorData | null>(null);
  const [error, setError] = useState('');
  const [assignOpen, setAssignOpen] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    try {
      const res = await api.monitor(token);
      if (mounted.current) {
        setData(res.data);
        setError('');
      }
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    }
  }, [token]);

  useEffect(() => {
    mounted.current = true;
    load();
    const iv = setInterval(load, 5000);
    window.addEventListener('admin:refresh', load);
    return () => {
      mounted.current = false;
      clearInterval(iv);
      window.removeEventListener('admin:refresh', load);
    };
  }, [load]);

  const openAssign = async (pcId: string) => {
    setAssignOpen(pcId);
    setError('');
  };

  const releasePc = async (candidateId: string) => {
    setActing('release');
    try {
      await api.releasePc(token, candidateId);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActing(null);
    }
  };

  if (!data) return error ? <ErrorBox msg={error} /> : <Spinner label={t('common.loading')} />;

  const s = data.summary as MonitorSummary;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-2xl font-bold text-gray-900">{t('admin.monitor')}</h1>
        <button className="btn-secondary" onClick={load}>↻ {t('admin.refresh')}</button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        <SummaryCard label={t('common.total')} value={s.totalPcs} color="text-slate-800" sub={t('admin.unitStations')} />
        <SummaryCard label={t('common.free')} value={s.freePcs} color="text-emerald-600" sub={t('admin.unitStations')} />
        <SummaryCard label={t('common.busy')} value={s.busyPcs} color="text-amber-600" sub={t('admin.unitStations')} />
        <SummaryCard label={t('admin.inProgress')} value={s.activeSessions} color="text-brand-600" sub={t('admin.unitExams')} />
        <SummaryCard label={t('admin.finished')} value={s.finishedSessions} color="text-violet-600" sub={t('admin.unitExams')} />
      </div>

      {error && <p className="text-sm text-red-600 mb-4">{error}</p>}

      {/* PC grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {data.grid.map((pc) => (
          <div
            key={pc.id}
            className={`card p-4 relative ${pc.status === 'BUSY' ? 'ring-1 ring-amber-300' : ''}`}
          >
            <div className="flex items-start justify-between mb-3">
              <div>
                <p className="font-mono font-bold text-gray-900">{pc.code}</p>
                {pc.name && <p className="text-xs text-gray-500">{pc.name}</p>}
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                  pc.status === 'BUSY'
                    ? 'bg-amber-100 text-amber-700'
                    : pc.lastResult?.result
                      ? 'bg-violet-100 text-violet-700'
                      : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {pc.status === 'BUSY' ? t('common.busy') : pc.lastResult?.result ? t('admin.finished') : t('common.free')}
              </span>
            </div>

            {pc.candidate ? (
              <div className="flex items-center gap-2 mb-3">
                <div className="h-10 w-10 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-bold shrink-0">
                  {pc.candidate.firstName[0]}{pc.candidate.lastName[0]}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-800 truncate">
                    {pc.candidate.firstName} {pc.candidate.lastName}
                  </p>
                  <p className="text-[10px] text-gray-500">ID {pc.candidate.id?.slice(0, 6)}</p>
                  {(pc.candidate.maxTrials || pc.candidate.durationMinutes) && (
                    <p className="text-[10px] text-brand-600 font-semibold">
                      {pc.candidate.maxTrials ? `${pc.candidate.maxTrials} ${t('admin.trialsCard')}` : ''}
                      {pc.candidate.maxTrials && pc.candidate.durationMinutes ? ' · ' : ''}
                      {pc.candidate.durationMinutes ? `${pc.candidate.durationMinutes} min` : ''}
                    </p>
                  )}
                  {(pc.candidate.courseTitle || pc.candidate.assignedExam) && (
                    <p className="text-[10px] text-gray-500 truncate">
                      {pc.candidate.courseTitle ?? t('admin.assignNoCourse')}
                      {pc.candidate.assignedExam ? ` → ${pc.candidate.assignedExam.title}` : ''}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-400 mb-3">{t('common.free')}</p>
            )}

            {pc.activeSession && (
              <div className="mb-3 text-xs bg-brand-50 border border-brand-100 rounded-lg px-2 py-1.5">
                <p className="font-semibold text-brand-800 truncate">{pc.activeSession.examTitle}</p>
                <p className="text-brand-600">{t('admin.inProgress')} · {mmss(pc.activeSession.timeRemaining)}</p>
              </div>
            )}

            {pc.lastResult && (
              <div className={`mb-3 text-xs rounded-lg px-2 py-1.5 ${pc.lastResult.result?.passed ? 'bg-emerald-50 border border-emerald-100' : 'bg-red-50 border border-red-100'}`}>
                <p className={`font-semibold ${pc.lastResult.result?.passed ? 'text-emerald-700' : 'text-red-700'}`}>
                  {pc.lastResult.result ? `${pc.lastResult.result.scorePercent}% · ${pc.lastResult.result.correctCount}/${pc.lastResult.result.totalQuestions}` : '—'}
                </p>
                <p className="text-gray-500 truncate">{pc.lastResult.examTitle}</p>
              </div>
            )}

            <div className="flex gap-2">
              {pc.candidate ? (
                <>
                  <button
                    className="btn-ghost !px-2 !py-1 text-xs"
                    onClick={() => void releasePc(pc.candidate!.id)}
                    disabled={acting !== null}
                  >
                    {t('common.release')}
                  </button>
                  <button
                    className="btn-primary !px-2 !py-1 text-xs"
                    onClick={() => void openAssign(pc.id)}
                    disabled={acting !== null}
                    title={t('admin.reassign')}
                  >
                    {t('common.assign')}
                  </button>
                </>
              ) : (
                <button
                  className="btn-primary !px-2 !py-1 text-xs"
                  onClick={() => void openAssign(pc.id)}
                  disabled={acting !== null}
                >
                  + {t('common.assign')}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Assign modal */}
      {assignOpen && (
        <AssignModal
          mode="pickCandidate"
          pcId={assignOpen}
          candidate={data?.grid.find((g) => g.id === assignOpen)?.candidate ?? null}
          onClose={() => setAssignOpen(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value, color, sub }: { label: string; value: number; color: string; sub: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-gray-500 uppercase tracking-wide">{label}</p>
      <p className={`text-3xl font-black ${color}`}>{value}</p>
      <p className="text-[10px] text-gray-400">{sub}</p>
    </div>
  );
}

function mmss(secs?: number | null): string {
  const s = Math.max(0, Math.round(secs ?? 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function ErrorBox({ msg }: { msg: string }) {
  return <div className="p-6 max-w-7xl mx-auto"><p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{msg}</p></div>;
}
