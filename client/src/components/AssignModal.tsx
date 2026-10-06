import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from './Spinner';
import type { Assignment, Candidate, Exam, Pc } from '../api/types';

export interface AssignModalOptions {
  /** The station being filled. Required for 'pickCandidate', optional for 'editCandidate'. */
  pcId?: string | null;
  /** Pre-selected candidate. When omitted (or in 'pickCandidate' mode) the admin picks one. */
  candidate?: Candidate | null;
  mode: 'pickCandidate' | 'editCandidate';
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/**
 * One assignment form for both admin entry points: pick a candidate for a
 * station (dashboard) or edit the rules of a candidate already on one.
 *
 * Setting a course or an exam locks the station to that exam. Leaving both
 * empty keeps the previous behaviour: any ACTIVE exam may be chosen at the PC.
 */
export default function AssignModal({ pcId, candidate, mode, onClose, onSaved }: AssignModalOptions) {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;

  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [pcs, setPcs] = useState<Pc[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [courses, setCourses] = useState<{ id: string; code: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const [stationId, setStationId] = useState<string>(pcId ?? candidate?.pc?.id ?? '');
  const [courseId, setCourseId] = useState<string>(candidate?.courseId ?? '');
  const [examId, setExamId] = useState<string>(candidate?.assignedExamId ?? '');
  const [trials, setTrials] = useState<string>(candidate?.maxTrials != null ? String(candidate.maxTrials) : '');
  const [duration, setDuration] = useState<string>(
    candidate?.durationMinutes != null ? String(candidate.durationMinutes) : '',
  );

  const [acting, setActing] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const [candRes, pcRes, examRes, courseRes] = await Promise.all([
        api.listCandidates(token, '?perPage=100&status=ACTIVE'),
        api.listPcs(token),
        api.listExams(token),
        api.adminCourses(token),
      ]);
      setCandidates(candRes.data as Candidate[]);
      setPcs(pcRes.data as Pc[]);
      setExams((examRes.data as Exam[]).filter((e) => e.status === 'ACTIVE'));
      setCourses(
        (courseRes.data as { id: string; code: string; titleEn?: string; titleKi?: string; titleFr?: string }[]).map(
          (c) => ({ id: c.id, code: c.code, title: c.titleEn || c.titleKi || c.titleFr || c.code }),
        ),
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // Only ACTIVE exams may be assigned, and an exam must belong to the chosen
  // course, so narrow the list whenever the course changes.
  const examOptions = exams.filter((e) => (courseId ? e.courseId === courseId : true));

  const pickCourse = (id: string) => {
    setCourseId(id);
    if (examId && !exams.some((e) => e.id === examId && (!id || e.courseId === id))) setExamId('');
  };

  const pickExam = (id: string) => {
    setExamId(id);
    const exam = exams.find((e) => e.id === id);
    if (exam?.courseId) setCourseId(exam.courseId);
  };

  const submit = async (id: string, station: string) => {
    if (!id || !station) return;
    const maxTrials = trials.trim() === '' ? null : Number(trials);
    const durationMinutes = duration.trim() === '' ? null : Number(duration);
    if (maxTrials !== null && (!Number.isInteger(maxTrials) || maxTrials < 1)) {
      setErr(t('admin.trialsInvalid'));
      return;
    }
    if (durationMinutes !== null && (!Number.isInteger(durationMinutes) || durationMinutes < 1)) {
      setErr(t('admin.durationInvalid'));
      return;
    }
    setActing(id);
    setErr('');
    try {
      const opts: Assignment = {
        maxTrials,
        durationMinutes,
        courseId: courseId || null,
        examId: examId || null,
      };
      await api.assignPc(token, id, station, opts);
      await onSaved();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setActing(null);
    }
  };

  const courseName = courses.find((c) => c.id === courseId)?.title;
  const examName = exams.find((e) => e.id === examId)?.title;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b">
          <h3 className="font-bold text-gray-900">{t('admin.assignTitle')}</h3>
          <p className="text-xs text-gray-500">
            {t('admin.station')} {pcs.find((p) => p.id === (pcId ?? stationId))?.code ?? pcId ?? '—'}
          </p>
        </div>

        <div className="overflow-y-auto p-4 flex-1 space-y-4">
          {err && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</p>}

          {mode === 'editCandidate' && (
            <div>
              <label className="label">{t('admin.station')}</label>
              <select className="input" value={stationId} onChange={(e) => setStationId(e.target.value)}>
                <option value="">{t('common.selectPc')}</option>
                {pcs
                  .filter((p) => !p.candidate || p.id === candidate?.pc?.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">{t('admin.assignCourse')}</label>
              <select className="input" value={courseId} onChange={(e) => pickCourse(e.target.value)}>
                <option value="">{t('admin.assignNoCourse')}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{t('admin.assignExam')}</label>
              <select
                className="input"
                value={examId}
                onChange={(e) => pickExam(e.target.value)}
                disabled={examOptions.length === 0}
              >
                <option value="">{t('admin.assignNoExam')}</option>
                {examOptions.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-[11px] text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-2">
            {t('admin.assignHint')}
            {(courseName || examName) && (
              <span className="block mt-1 font-semibold text-brand-700">
                {courseName ?? '—'}
                {examName ? ` → ${examName}` : ''}
              </span>
            )}
          </p>

          <div className="px-3 py-2 bg-brand-50 rounded-lg grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-brand-800">{t('admin.trials')}</label>
              <input
                type="number"
                min={1}
                className="input !mt-1 text-sm"
                placeholder={t('admin.trialsPlaceholder')}
                value={trials}
                onChange={(e) => setTrials(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-brand-800">{t('admin.duration')}</label>
              <input
                type="number"
                min={1}
                className="input !mt-1 text-sm"
                placeholder={t('admin.durationPlaceholder')}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>
          </div>

          {mode === 'pickCandidate' && (
            <div>
              {loading ? (
                <Spinner />
              ) : candidates.length === 0 ? (
                <p className="text-sm text-gray-500 py-6 text-center">{t('admin.emptyCandidates')}</p>
              ) : (
                candidates
                  .filter((c) => !c.pc || c.id === candidate?.id)
                  .map((c) => (
                    <button
                      key={c.id}
                      onClick={() => void submit(c.id, stationId || pcId || '')}
                      disabled={acting !== null}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-brand-50 text-left"
                    >
                      <div className="h-9 w-9 rounded-full bg-gray-100 flex items-center justify-center font-bold text-gray-600 shrink-0">
                        {c.firstName[0]}
                        {c.lastName[0]}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-gray-800 truncate">
                          {c.firstName} {c.lastName}
                        </p>
                        <p className="text-[11px] text-gray-500">{c.nationalId}</p>
                      </div>
                      <span className="text-brand-600 font-bold text-sm">{acting === c.id ? '…' : '→'}</span>
                    </button>
                  ))
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          {mode === 'editCandidate' && (
            <button
              className="btn-primary"
              onClick={() => void submit(candidate?.id ?? '', stationId)}
              disabled={acting !== null || !stationId}
            >
              {acting ? t('common.loading') : t('common.save')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}