import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type { Pc } from '../api/types';

export default function AdminPCs() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [pcs, setPcs] = useState<Pc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [single, setSingle] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listPcs(token);
      setPcs(res.data as Pc[]);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const addSingle = async () => {
    if (!single.trim()) return;
    setBusy(true);
    try {
      await api.createPc(token, { code: single.trim() });
      setSingle('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addBulk = async () => {
    const codes = bulkText.split(/[\n,;\s]+/).filter(Boolean);
    if (codes.length === 0) return;
    setBusy(true);
    try {
      const res = await api.bulkPcs(token, codes);
      setBulkText('');
      await load();
      window.alert(`Created ${res.created}, skipped ${res.skipped}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (pc: Pc) => {
    if (!window.confirm(t('admin.pcDelete').replace('{code}', pc.code))) return;
    try {
      await api.deletePc(token, pc.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-5">{t('admin.pcs')}</h1>

      {error && <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      <div className="grid md:grid-cols-2 gap-4 mb-6">
        <div className="card p-4">
          <h3 className="font-semibold text-gray-800 mb-2">{t('admin.pc.addSingle')}</h3>
          <div className="flex gap-2">
            <input className="input font-mono uppercase" placeholder="PC-01" value={single}
              onChange={(e) => setSingle(e.target.value.toUpperCase())} />
            <button className="btn-primary shrink-0" onClick={() => void addSingle()} disabled={busy || !single.trim()}>+ {t('common.add')}</button>
          </div>
        </div>
        <div className="card p-4">
          <h3 className="font-semibold text-gray-800 mb-2">{t('admin.pc.addMany')}</h3>
          <textarea className="input !min-h-[60px] font-mono text-xs" placeholder={"PC-01, PC-02, PC-03 ..."} value={bulkText}
            onChange={(e) => setBulkText(e.target.value)} />
          <button className="btn-primary mt-2" onClick={() => void addBulk()} disabled={busy}>
            {t('admin.pc.register').replace('{n}', String(bulkText.split(/[\n,;\s]+/).filter(Boolean).length))}
          </button>
        </div>
      </div>

      {loading ? (
        <Spinner label={t('common.loading')} />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {pcs.map((pc) => (
            <div key={pc.id} className={`card p-3 ${pc.status === 'BUSY' ? 'bg-amber-50' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-gray-900">{pc.code}</span>
                <span className={`h-2.5 w-2.5 rounded-full ${pc.status === 'BUSY' ? 'bg-amber-500' : 'bg-emerald-500'}`} title={pc.status} />
              </div>
              {pc.candidate && (
                <p className="text-xs text-gray-600 mt-1 truncate">
                  {pc.candidate.firstName} {pc.candidate.lastName}
                </p>
              )}
              <button className="btn-ghost !px-1 !py-0.5 text-[11px] !text-red-600 mt-2" onClick={() => void remove(pc)}>
                {t('common.delete')}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}