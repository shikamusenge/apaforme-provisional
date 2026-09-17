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
  const [storedToken, setStoredToken] = useState(() => localStorage.getItem('pcToken'));
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [activeExams, setActiveExams] = useState<Exam[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);

  const connect = async (c: string) => {
    setBusy(true);
    setError('');
    try {
      const res = await api.pcLogin(c.trim());
      localStorage.setItem('pcToken', res.token);
      localStorage.setItem('pcCode', res.pc.code);
      setStoredToken(res.token);
      setCandidate(res.candidate as Candidate | null);
      const exams = await api.pcExams(res.token);
      setActiveExams(exams.data as Exam[]);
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

        {/* RNP / Government header */}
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

              {activeExams.length === 0 ? (
                <div className="text-center py-4 text-gray-500 text-sm">{t('pc.waiting')}</div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Select exam</p>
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
                onClick={() => {
                  localStorage.removeItem('pcToken');
                  localStorage.removeItem('pcCode');
                  setStoredToken(null);
                  setCandidate(null);
                  setCode('');
                }}
                className="btn-ghost w-full"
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