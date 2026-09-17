import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type { Candidate, Pc } from '../api/types';

interface MonitorData {
  summary: { totalPcs: number; busyPcs: number; freePcs: number; totalSessions: number; activeSessions: number; finishedSessions: number };
  grid: (Pc & {
    activeSession?: { id: string; examTitle: string; startedAt?: string | null; timeRemaining?: number | null } | null;
    lastResult?: { id: string; examTitle: string; endedAt?: string | null; result: { passed: boolean; scorePercent: number; correctCount: number; totalQuestions: number } | null } | null;
  })[];
}

export default function AdminDashboard() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [data, setData] = useState<MonitorData | null>(null);
  const [error, setError] = useState('');
  const [assignOpen, setAssignOpen] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candsLoading, setCandsLoading] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    try {
      const res = await api.monitor(token);
      if (mounted.current) {
        setData(res.data as MonitorData);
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
    setCandsLoading(true);
    try {
      const res = await api.listCandidates(token, '?perPage=100&status=ACTIVE');
      setCandidates((res.data as Candidate[]).filter((c) => !c.pc));
    } catch {
      /* ignore */
    } finally {
      setCandsLoading(false);
    }
  };

  const assignCandidate = async (pcId: string, candidateId: string) => {
    setActing(candidateId);
    try {
      await api.assignPc(token, candidateId, pcId);
      setAssignOpen(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActing(null);
    }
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

  const s = data.summary as MonitorData['summary'];

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-2xl font-bold text-gray-900">{t('admin.monitor')}</h1>
        <button className="btn-secondary" onClick={load}>↻ Refresh</button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        <SummaryCard label={t('common.total')} value={s.totalPcs} color="text-slate-800" sub="stations" />
        <SummaryCard label={t('common.free')} value={s.freePcs} color="text-emerald-600" sub="stations" />
        <SummaryCard label={t('common.busy')} value={s.busyPcs} color="text-amber-600" sub="stations" />
        <SummaryCard label={t('admin.inProgress')} value={s.activeSessions} color="text-brand-600" sub="exams" />
        <SummaryCard label={t('admin.finished')} value={s.finishedSessions} color="text-violet-600" sub="exams" />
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
                <button
                  className="btn-ghost !px-2 !py-1 text-xs"
                  onClick={() => void releasePc(pc.candidate!.id)}
                  disabled={acting !== null}
                >
                  Release
                </button>
              ) : (
                <button
                  className="btn-primary !px-2 !py-1 text-xs"
                  onClick={() => void openAssign(pc.id)}
                  disabled={acting !== null}
                >
                  + Assign
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Assign modal */}
      {assignOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setAssignOpen(null)}>
          <div className="bg-white rounded-xl w-full max-w-md max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b">
              <h3 className="font-bold text-gray-900">Assign candidate</h3>
              <p className="text-xs text-gray-500">Station {assignOpen}</p>
            </div>
            <div className="overflow-y-auto p-3 flex-1">
              {candsLoading ? (
                <Spinner />
              ) : candidates.length === 0 ? (
                <p className="text-sm text-gray-500 py-6 text-center">All candidates are assigned. Register new candidates first.</p>
              ) : (
                candidates.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => void assignCandidate(assignOpen, c.id)}
                    disabled={acting === c.id}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-brand-50 text-left"
                  >
                    <div className="h-9 w-9 rounded-full bg-gray-100 flex items-center justify-center font-bold text-gray-600 shrink-0">
                      {c.firstName[0]}{c.lastName[0]}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-gray-800 truncate">{c.firstName} {c.lastName}</p>
                      <p className="text-[11px] text-gray-500">{c.nationalId}</p>
                    </div>
                    <span className="text-brand-600 font-bold text-sm">{acting === c.id ? '…' : '→'}</span>
                  </button>
                ))
              )}
            </div>
            <div className="px-5 py-3 border-t flex justify-end">
              <button className="btn-secondary" onClick={() => setAssignOpen(null)}>{t('common.cancel')}</button>
            </div>
          </div>
        </div>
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