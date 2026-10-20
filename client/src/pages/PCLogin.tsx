import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import LanguageSwitcher from '../components/LanguageSwitcher';
import type { Candidate, Exam } from '../api/types';

export default function PCLogin() {
  const { t } = useI18n();
  const navigate = useNavigate();

  const [code, setCode] = useState(() => localStorage.getItem('pcCode') ?? '');
  const [pcMac, setPcMac] = useState(() => localStorage.getItem('pcMac') ?? '');
  const [storedToken, setStoredToken] = useState(() => localStorage.getItem('pcToken'));
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [activeExams, setActiveExams] = useState<Exam[]>([]);
  const [course, setCourse] = useState<{ id: string; code: string; title: string } | null>(null);
  const [assignedExam, setAssignedExam] = useState<{ id: string; title: string } | null>(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);

  const connect = async (c: string) => {
    setBusy(true);
    setError('');
    try {
      const res = await api.pcLogin(c.trim(), pcMac.trim() || undefined);
      localStorage.setItem('pcToken', res.token);
      localStorage.setItem('pcCode', res.pc.code);
      localStorage.setItem('pcMac', pcMac.trim());
      setStoredToken(res.token);
      setCandidate(res.candidate as Candidate | null);
      setCourse(res.course);
      setAssignedExam(res.assignedExam);
      const exams = await api.pcExams(res.token);
      setActiveExams(exams.data as Exam[]);
      setLocked(exams.locked);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (storedToken) void connect(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    void connect(code);
  };

  const clearSession = () => {
    localStorage.removeItem('pcToken');
    localStorage.removeItem('pcCode');
    localStorage.removeItem('pcMac');
    setStoredToken(null);
    setCandidate(null);
    setCourse(null);
    setAssignedExam(null);
    setLocked(false);
    setCode('');
    setPcMac('');
  };

  const startExam = async (examId: string) => {
    if (!storedToken) return;
    setStarting(examId);
    try {
      const pay = await api.pcStart(storedToken, examId, candidate?.preferredLang ?? 'EN');
      if (!pay.session || !Array.isArray(pay.questions)) throw new Error('Empty session');
      navigate('/pc/exam', { state: { payload: pay } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(null);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-700 via-brand-600 to-slate-800 p-4">
      <div className="w-full max-w-md">
        <LanguageSwitcher dark />

        {/* APAFORME DS / Government header */}
        <div className="text-center text-white mb-6">
          <div className="mx-auto h-16 w-16 rounded-full bg-white/15 border-2 border-white/40 flex items-center justify-center mb-3">
            <span className="text-2xl font-black tracking-tight">RNP</span>
          </div>
          <h1 className="text-2xl font-bold">{t('app.title')}</h1>
          <p className="text-white/80 text-sm mt-1">{t('app.subtitle')}</p>
        </div>

        <div className="card p-6">
          {!candidate ? (
            <form onSubmit={onSubmit} className="space-y-4">
              <div>
                <label className="label">{t('pc.login.title')}</label>
                <p className="text-xs text-gray-500 mb-2">{t('pc.login.hint')}</p>
                <input
                  className="input text-2xl tracking-[0.3em] text-center font-mono uppercase"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="PC-01"
                  autoFocus
                />
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-2">{t('pc.login.macHint')}</p>
                <input
                  className="input font-mono tracking-wider text-center"
                  value={pcMac}
                  onChange={(e) => setPcMac(e.target.value)}
                  placeholder="00:1A:2B:3C:4D:5E"
                />
              </div>
              {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
              <button className="btn-primary w-full py-3 text-base" disabled={busy || !code.trim()}>
                {busy ? t('common.loading') : t('pc.login.button')}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                {candidate.photoPath ? (
                  <img src={candidate.photoPath} alt="" className="h-16 w-16 rounded-full object-cover border-2 border-brand-100" />
                ) : (
                  <div className="h-16 w-16 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-2xl font-bold">
                    {candidate.firstName[0]}{candidate.lastName[0]}
                  </div>
                )}
                <div>
                  <p className="text-xs text-gray-500">{t('pc.welcome')}</p>
                  <h2 className="text-xl font-bold text-gray-900">
                    {candidate.firstName} {candidate.middleName ? candidate.middleName + ' ' : ''}{candidate.lastName}
                  </h2>
                  <p className="text-sm text-gray-500">{candidate.nationalId}</p>
                </div>
              </div>

              {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

              {(locked || course || assignedExam) && (
                <div className="rounded-xl border-2 border-brand-200 bg-brand-50/60 px-3.5 py-3 space-y-1.5">
                  {course && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-brand-500">
                        {t('pc.yourCourse')}
                      </span>
                      <span className="text-sm font-semibold text-brand-900 truncate">{course.title}</span>
                    </div>
                  )}
                  {assignedExam && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-brand-500">
                        {t('pc.yourExam')}
                      </span>
                      <span className="text-sm font-semibold text-brand-900 truncate">{assignedExam.title}</span>
                    </div>
                  )}
                  {locked && (
                    <p className="text-[11px] text-brand-700 flex items-start gap-1.5">
                      <span aria-hidden>🔒</span>
                      <span>{assignedExam ? t('pc.lockedByAdmin') : t('pc.lockedByCourse')}</span>
                    </p>
                  )}
                </div>
              )}

              {course && (
                <button onClick={() => navigate('/learn')} className="btn-secondary w-full justify-between py-3">
                  <span className="font-semibold">📚 {t('learn.studyCourse')}</span>
                  <span className="text-xs opacity-70">→</span>
                </button>
              )}

              {activeExams.length === 0 ? (
                <div className="text-center py-4 text-gray-500 text-sm">
                  {assignedExam ? t('pc.noExamAssigned') : t('pc.waiting')}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{t('pc.selectExam')}</p>
                  {activeExams.map((ex) => (
                    <button
                      key={ex.id}
                      onClick={() => void startExam(ex.id)}
                      disabled={starting === ex.id}
                      className="btn-primary w-full justify-between py-3"
                    >
                      <span className="font-semibold">{ex.title}</span>
                      <span className="text-xs opacity-80">
                        {ex.numQuestions}Q · {ex.timerMinutes}m · {ex.passPercent}%
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <button
                className="btn-ghost w-full"
                onClick={clearSession}
              >
                ←
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}