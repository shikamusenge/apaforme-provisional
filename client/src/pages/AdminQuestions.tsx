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
  pattern: string;
  category: string;
  correctLetter: '' | 'A' | 'B' | 'C' | 'D';
  imagePath: string | null;
  optionImageA: string | null;
  optionImageB: string | null;
  optionImageC: string | null;
  optionImageD: string | null;
  contents: (QuestionContent & { _editing?: boolean })[];
  _newImage?: File | null;
  _optFiles?: Partial<Record<'A' | 'B' | 'C' | 'D', File>>;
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
  const imageFileRef = useRef<HTMLInputElement>(null);
  const optImageFileRef = useRef<HTMLInputElement>(null);
  const optSlotRef = useRef<'A' | 'B' | 'C' | 'D' | null>(null);

  const openEdit = (q: Row) => {
    setEditing(q);
    setEditError('');
    const allLangs = ['KI', 'EN', 'FR'] as const;
    const contents = allLangs.map((lang) => {
      const existing = q.contents.find((c) => c.lang === lang);
      return existing
        ? { ...existing }
        : { lang, text: '', optionA: '', optionB: '', optionC: '', optionD: '' };
    });
    setForm({
      number: q.number,
      pattern: q.pattern ?? '',
      category: q.category ?? '',
      correctLetter: q.correctLetter ?? '',
      imagePath: q.imagePath ?? null,
      optionImageA: q.optionImageA ?? null,
      optionImageB: q.optionImageB ?? null,
      optionImageC: q.optionImageC ?? null,
      optionImageD: q.optionImageD ?? null,
      contents,
      _newImage: null,
      _optFiles: {},
    });
  };

  const optKey = (l: 'A' | 'B' | 'C' | 'D') => `optionImage${l}` as const;

  const setContent = (lang: string, key: 'text' | 'optionA' | 'optionB' | 'optionC' | 'optionD', value: string) => {
    setForm((f) => (f ? { ...f, contents: f.contents.map((c) => (c.lang === lang ? { ...c, [key]: value } : c)) } : f));
  };

  const saveEdit = async () => {
    if (!form || !editing) return;
    setEditSaving(true);
    setEditError('');
    try {
      // Upload a newly chosen main image and per-option images first; the
      // returned paths are saved with the rest of the question.
      const imagePath = form._newImage
        ? (await api.questionImage(token, editing.id, form._newImage)).imagePath ?? null
        : form.imagePath;
      const optPaths: Record<'A' | 'B' | 'C' | 'D', string | null> = {
        A: form.optionImageA,
        B: form.optionImageB,
        C: form.optionImageC,
        D: form.optionImageD,
      };
      for (const l of ['A', 'B', 'C', 'D'] as const) {
        const f = form._optFiles?.[l];
        if (f) {
          const up = await api.questionImage(token, editing.id, f, l);
          optPaths[l] = up.imagePath ?? null;
        }
      }
      const contents = form.contents
        .filter((c) => c.text.trim().length > 0)
        .map((c) => ({
          lang: c.lang,
          text: c.text,
          optionA: c.optionA,
          optionB: c.optionB,
          optionC: c.optionC,
          optionD: c.optionD,
        }));
      if (contents.length === 0) {
        setEditError('At least one language content (with text) is required.');
        setEditSaving(false);
        return;
      }
      await api.updateQuestion(token, editing.id, {
        number: form.number,
        pattern: form.pattern.trim() || null,
        category: form.category.trim() || null,
        correctLetter: form.correctLetter || null,
        imagePath,
        optionImageA: optPaths.A,
        optionImageB: optPaths.B,
        optionImageC: optPaths.C,
        optionImageD: optPaths.D,
        contents,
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
    if (!window.confirm(t('admin.questionDelete').replace('{num}', String(q.number)))) return;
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
            {counts.total} {t('common.total')} · {counts.withImage} {t('common.withImages')}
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
            {importing ? t('common.loading') : t('admin.q.import')}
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
        <span className="text-sm text-gray-600">{t('common.page')} {page}</span>
        <button className="btn-secondary !py-1 text-xs" disabled={page * 50 >= total} onClick={() => setPage((p) => p + 1)}>→</button>
      </div>

      {/* Edit question modal (view & edit all options + answer) */}
      {form && editing && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setEditing(null)}>
          <div className="bg-white rounded-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900">{t('common.edit')} — Q{editing.number}</h3>
              <span className="text-xs font-mono text-gray-400">{form.pattern || '—'}</span>
            </div>

            <div className="grid grid-cols-12 gap-3 mb-4">
              <div className="col-span-3">
                <label className="label">{t('admin.q.number')}</label>
                <input
                  className="input"
                  type="number"
                  value={form.number}
                  onChange={(e) => setForm({ ...form, number: Number(e.target.value) })}
                />
              </div>
              <div className="col-span-3">
                <label className="label">{t('admin.q.pattern')}</label>
                <input
                  className="input"
                  value={form.pattern}
                  placeholder="A4"
                  onChange={(e) => setForm({ ...form, pattern: e.target.value })}
                />
              </div>
              <div className="col-span-3">
                <label className="label">{t('admin.q.correct')}</label>
                <select
                  className="input"
                  value={form.correctLetter}
                  onChange={(e) => setForm({ ...form, correctLetter: e.target.value as EditForm['correctLetter'] })}
                >
                  <option value="">— {t('common.none')}</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </div>
              <div className="col-span-3">
                <label className="label">{t('admin.q.category')}</label>
                <input
                  className="input"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
              </div>
            </div>

            {/* Editable image */}
            <div className="mb-5 border border-gray-200 rounded-lg p-3">
              <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wide">{t('admin.q.image')}</p>
              <div className="flex items-center gap-4 flex-wrap">
                {form.imagePath || form._newImage ? (
                  <img
                    src={form._newImage ? URL.createObjectURL(form._newImage) : form.imagePath ?? undefined}
                    alt=""
                    className="h-20 w-28 object-contain border rounded bg-slate-50"
                  />
                ) : (
                  <div className="h-20 w-28 rounded border border-dashed border-gray-300 flex items-center justify-center text-xs text-gray-400">
                    {t('common.none')}
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  <input
                    ref={imageFileRef}
                    type="file" accept="image/*" className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setForm((cur) => (cur ? { ...cur, _newImage: f } : cur));
                      e.target.value = '';
                    }}
                  />
                  <button type="button" className="btn-secondary text-xs" onClick={() => imageFileRef.current?.click()}>
                    {t('admin.q.imageChange')}
                  </button>
                  {form.imagePath && (
                    <button
                      type="button"
                      className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                      onClick={() => setForm((cur) => (cur ? { ...cur, imagePath: null, _newImage: null } : cur))}
                    >
                      {t('admin.q.imageRemove')}
                    </button>
                  )}
                  {form._newImage && <p className="text-[11px] text-gray-400">{form._newImage.name}</p>}
                </div>
              </div>
            </div>

            {/* Per-option images */}
            <div className="mb-5 border border-gray-200 rounded-lg p-3">
              <p className="text-xs font-bold text-gray-500 mb-3 uppercase tracking-wide">{t('admin.q.optionImages')}</p>
              <input
                ref={optImageFileRef}
                type="file" accept="image/*" className="hidden"
                onChange={(e) => {
                  const l = optSlotRef.current;
                  const f = e.target.files?.[0];
                  if (l && f) {
                    setForm((cur) => (cur ? { ...cur, _optFiles: { ...cur._optFiles, [l]: f } } : cur));
                  }
                  optSlotRef.current = null;
                  e.target.value = '';
                }}
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(['A', 'B', 'C', 'D'] as const).map((l) => {
                  const base = form[optKey(l)];
                  const pending = form._optFiles?.[l] ?? null;
                  const preview = pending ? URL.createObjectURL(pending) : (base ?? null);
                  return (
                    <div key={l} className="rounded-lg border border-gray-200 p-2 flex flex-col items-center gap-2">
                      <span className="h-6 w-6 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center font-bold text-xs">{l}</span>
                      {preview ? (
                        <img src={preview} alt="" className="h-14 w-full object-contain border rounded bg-slate-50" />
                      ) : (
                        <div className="h-14 w-full rounded border border-dashed border-gray-300 flex items-center justify-center text-[11px] text-gray-400">
                          {t('common.none')}
                        </div>
                      )}
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className="btn-secondary !px-2 !py-1 text-[11px]"
                          onClick={() => {
                            optSlotRef.current = l;
                            optImageFileRef.current?.click();
                          }}
                        >
                          {t('admin.q.imageChange')}
                        </button>
                        {(base || pending) && (
                          <button
                            type="button"
                            className="btn-ghost !px-2 !py-1 text-[11px] !text-red-600"
                            onClick={() =>
                              setForm((cur) =>
                                cur ? { ...cur, [optKey(l)]: null, _optFiles: { ...cur._optFiles, [l]: null } } : cur
                              )
                            }
                          >
                            {t('admin.q.imageRemove')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {form.contents.map((c) => (
              <div key={c.lang} className="mb-4 border border-gray-200 rounded-lg p-3">
                <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wide flex items-center gap-2">
                  {c.lang}
                  {!c.text.trim() && <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 normal-case">Missing translation</span>}
                </p>
                <label className="label">{t('admin.q.text')}</label>
                <textarea
                  className="input !h-16 resize-y"
                  value={c.text}
                  onChange={(e) => setContent(c.lang, 'text', e.target.value)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                  {(['optionA', 'optionB', 'optionC', 'optionD'] as const).map((k) => (
                    <div key={k}>
                      <label className="label">{t('admin.q.opt')}{k.replace('option', '')}</label>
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