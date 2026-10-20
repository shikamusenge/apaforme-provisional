import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type { Pc } from '../api/types';

function displayMac(mac?: string | null): string {
  if (!mac) return '';
  return mac.replace(/[^0-9A-Fa-f]/g, '').toUpperCase().replace(/(.{2})(?=.)/g, '$1:');
}

export default function AdminPCs() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [pcs, setPcs] = useState<Pc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [single, setSingle] = useState('');
  const [singleMac, setSingleMac] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editMac, setEditMac] = useState('');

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
    if (!single.trim() || !singleMac.trim()) {
      setError(t('admin.pc.macRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.createPc(token, { code: single.trim(), macAddress: singleMac.trim() });
      setSingle('');
      setSingleMac('');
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

  const saveEdit = async (pc: Pc) => {
    const mac = editMac.trim();
    const data: { code?: string; name?: string | null; macAddress?: string } = {};
    if (editName.trim() !== (pc.name ?? '')) data.name = editName.trim() || null;
    if (mac && mac !== displayMac(pc.macAddress)) data.macAddress = mac;
    try {
      if (Object.keys(data).length > 0) await api.updatePc(token, pc.id, data);
      setEditing(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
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
          <div className="space-y-2">
            <input className="input font-mono uppercase" placeholder="PC-01" value={single}
              onChange={(e) => setSingle(e.target.value.toUpperCase())} />
            <input className="input font-mono" placeholder="00:1A:2B:3C:4D:5E" value={singleMac}
              onChange={(e) => setSingleMac(e.target.value)} />
            <button className="btn-primary w-full" onClick={() => void addSingle()} disabled={busy || !single.trim() || !singleMac.trim()}>
              + {t('common.add')}
            </button>
          </div>
        </div>
        <div className="card p-4">
          <h3 className="font-semibold text-gray-800 mb-2">{t('admin.pc.addMany')}</h3>
          <textarea className="input !min-h-[60px] font-mono text-xs" placeholder={"PC-01, PC-02, PC-03 ..."} value={bulkText}
            onChange={(e) => setBulkText(e.target.value)} />
          <p className="text-[11px] text-gray-500 mt-1">{t('admin.pc.macBulkHint')}</p>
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
              {pc.name && <p className="text-xs text-gray-500 mt-0.5 truncate">{pc.name}</p>}
              {pc.candidate && (
                <p className="text-xs text-gray-600 mt-1 truncate">
                  {pc.candidate.firstName} {pc.candidate.lastName}
                </p>
              )}
              <p className={`font-mono text-[10px] mt-1 truncate ${pc.macAddress ? 'text-gray-500' : 'text-amber-600'}`}>
                {pc.macAddress ? displayMac(pc.macAddress) : t('admin.pc.noMac')}
              </p>

              {editing === pc.id ? (
                <div className="mt-2 space-y-1.5">
                  <input className="input !py-1 text-xs" placeholder={t('admin.pc.nameLabel')} value={editName}
                    onChange={(e) => setEditName(e.target.value)} />
                  <input className="input !py-1 font-mono text-xs" placeholder="00:1A:2B:3C:4D:5E" value={editMac}
                    onChange={(e) => setEditMac(e.target.value)} />
                  <div className="flex gap-1.5">
                    <button className="btn-primary !py-1 !px-2 text-[11px] flex-1" onClick={() => void saveEdit(pc)}>{t('common.save')}</button>
                    <button className="btn-ghost !py-1 !px-2 text-[11px]" onClick={() => setEditing(null)}>{t('common.cancel')}</button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-1.5 mt-2">
                  <button className="btn-ghost !px-1.5 !py-0.5 text-[11px] flex-1"
                    onClick={() => {
                      setEditing(pc.id);
                      setEditName(pc.name ?? '');
                      setEditMac(displayMac(pc.macAddress));
                    }}>
                    {t('common.edit')}
                  </button>
                  <button className="btn-ghost !px-1.5 !py-0.5 text-[11px] !text-red-600" onClick={() => void remove(pc)}>
                    {t('common.delete')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}