import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type { Question, QuestionContent } from '../api/types';

interface Row extends Question {
  text_en: string;
  text_fr: string;
  text_ki: string;
}

interface EditForm {
  number: number;
  category: string;
  correctLetter: '' | 'A' | 'B' | 'C' | 'D';
  contents: (QuestionContent & { _editing?: boolean })[];
}

export default function AdminQuestions() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<{ total: number; withImage: number }>({ total: 0, withImage: 0 });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<EditForm | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const openEdit = (q: Row) => {
    setEditing(q);
    setEditError('');
    setForm({
      number: q.number,
      category: q.category ?? '',
      correctLetter: q.correctLetter ?? '',
      contents: q.contents.map((c) => ({ ...c })),
    });
  };

  const setContent = (lang: string, key: 'text' | 'optionA' | 'optionB' | 'optionC' | 'optionD', value: string) => {
    setForm((f) => (f ? { ...f, contents: f.contents.map((c) => (c.lang === lang ? { ...c, [key]: value } : c)) } : f));
  };

  const saveEdit = async () => {
    if (!form || !editing) return;
    setEditSaving(true);
    setEditError('');
    try {
      await api.updateQuestion(token, editing.id, {
        number: form.number,
        category: form.category.trim() || null,
        correctLetter: form.correctLetter || null,
        contents: form.contents.map((c) => ({
          lang: c.lang,
          text: c.text,
          optionA: c.optionA,
          optionB: c.optionB,
          optionC: c.optionC,
          optionD: c.optionD,
        })),
      });
      setEditing(null);
      setForm(null);
      await load();
    } catch (e) {
      setEditError((e as Error).message);
    } finally {
      setEditSaving(false);
    }
  };

  const remove = async (q: Row) => {
    if (!window.confirm(`Delete question ${q.number}?`)) return;
    setError('');
    try {
      await api.deleteQuestion(token, q.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), perPage: '50' });
      if (search) params.set('search', search);
      const [listRes, countRes] = await Promise.all([
        api.listQuestions(token, `?${params.toString()}`),
        api.questionCounts(token),
      ]);
      const data = listRes.data as Question[];
      setRows(
        data.map((q) => {
          const byLang = Object.fromEntries(q.contents.map((c) => [c.lang, c]));
          return {
            ...q,
            text_en: byLang.EN?.text ?? byLang.FR?.text ?? '',
            text_fr: byLang.FR?.text ?? byLang.EN?.text ?? '',
            text_ki: byLang.KI?.text ?? byLang.EN?.text ?? '',
          };
        }),
      );
      setTotal(listRes.total);
      setCounts(countRes.data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, search, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const onImport = async (file: File) => {
    setImporting(true);
    setError('');
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const list = Array.isArray(json) ? json : json.questions;
      if (!Array.isArray(list)) throw new Error('Bad format: expected an array or { questions: [...] }');
      const res = await api.importQuestions(token, list);
      window.alert(`Import complete: ${res.created} created, ${res.updated} updated, ${res.total} total.`);
      setPage(1);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('admin.questions')}</h1>
          <p className="text-sm text-gray-500">
            {counts.total} {t('common.total')} · {counts.withImage} with images
          </p>
        </div>
        <div className="flex gap-2">
          <input
            className="input !w-64"
            placeholder={t('common.search')}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
          <input ref={fileRef} type="file" accept="application/json" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); e.target.value = ''; }} />
          <button className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={importing}>
            {importing ? t('common.loading') : 'Import JSON'}
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      {loading ? (
        <Spinner label={t('common.loading')} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-500 border-b border-gray-200">
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">EN</th>
                <th className="px-4 py-3">FR</th>
                <th className="px-4 py-3">KN</th>
                <th className="px-4 py-3">Ans</th>
                <th className="px-4 py-3">Img</th>
                <th className="px-4 py-3 text-right">{t('admin.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => (
                <tr key={q.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50 align-top">
                  <td className="px-4 py-2.5 font-mono font-bold text-gray-700">{q.number}</td>
                  <td className="px-4 py-2.5 max-w-[260px]"><p className="line-clamp-2 text-gray-800">{q.text_en}</p></td>
                  <td className="px-4 py-2.5 max-w-[260px]"><p className="line-clamp-2 text-gray-600">{q.text_fr || '—'}</p></td>
                  <td className="px-4 py-2.5 max-w-[260px]"><p className="line-clamp-2 text-gray-600">{q.text_ki || '—'}</p></td>
                  <td className="px-4 py-2.5">{q.correctLetter ? <span className="text-xs font-black text-brand-700 border border-brand-200 rounded-full h-6 w-6 inline-flex items-center justify-center">{q.correctLetter}</span> : <span className="text-xs text-gray-400">—</span>}</td>
                  <td className="px-4 py-2.5">
                    {q.imagePath ? (
                      <img src={q.imagePath} alt="" className="h-10 w-14 object-contain border rounded" />
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => openEdit(q)}>{t('common.edit')}</button>
                    <button className="btn-ghost !px-2 !py-1 text-xs !text-red-600" onClick={() => void remove(q)}>{t('common.delete')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center gap-2 mt-4">
        <button className="btn-secondary !py-1 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>←</button>
        <span className="text-sm text-gray-600">Page {page}</span>
        <button className="btn-secondary !py-1 text-xs" disabled={page * 50 >= total} onClick={() => setPage((p) => p + 1)}>→</button>
      </div>

      {/* Edit question modal (view & edit all options + answer) */}
      {form && editing && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setEditing(null)}>
          <div className="bg-white rounded-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900">{t('common.edit')} — Q{editing.number}</h3>
              {editing.imagePath && <img src={editing.imagePath} alt="" className="h-14 w-20 object-contain border rounded" />}
            </div>

            <div className="grid grid-cols-12 gap-3 mb-4">
              <div className="col-span-4">
                <label className="label">Number</label>
                <input
                  className="input"
                  type="number"
                  value={form.number}
                  onChange={(e) => setForm({ ...form, number: Number(e.target.value) })}
                />
              </div>
              <div className="col-span-4">
                <label className="label">Correct answer</label>
                <select
                  className="input"
                  value={form.correctLetter}
                  onChange={(e) => setForm({ ...form, correctLetter: e.target.value as EditForm['correctLetter'] })}
                >
                  <option value="">— (none)</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </div>
              <div className="col-span-4">
                <label className="label">Category</label>
                <input
                  className="input"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
              </div>
            </div>

            {form.contents.map((c) => (
              <div key={c.lang} className="mb-4 border border-gray-200 rounded-lg p-3">
                <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wide">{c.lang}</p>
                <label className="label">Text</label>
                <textarea
                  className="input !h-16 resize-y"
                  value={c.text}
                  onChange={(e) => setContent(c.lang, 'text', e.target.value)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                  {(['optionA', 'optionB', 'optionC', 'optionD'] as const).map((k) => (
                    <div key={k}>
                      <label className="label">{k.replace('option', 'Opt ')}</label>
                      <textarea
                        className="input !h-12 resize-y"
                        value={c[k]}
                        onChange={(e) => setContent(c.lang, k, e.target.value)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {editError && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{editError}</p>}

            <div className="flex justify-end gap-2 border-t pt-4">
              <button className="btn-secondary" onClick={() => setEditing(null)}>{t('common.cancel')}</button>
              <button className="btn-primary" onClick={() => void saveEdit()} disabled={editSaving}>
                {editSaving ? t('common.loading') : t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}