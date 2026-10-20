import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import type {
  AdminCourseDetail,
  AdminCourseSummary,
  AdminLessonSummary,
  CourseLessonRef,
  CourseTitleRow,
  LangCode,
} from '../api/types';

const LANGS: LangCode[] = ['EN', 'KI', 'FR'];

const blankTitles = (): CourseTitleRow[] => LANGS.map((lang) => ({ lang, title: '', summary: '' }));

interface Form {
  id: string | null;
  code: string;
  category: string;
  order: number;
  status: 'DRAFT' | 'PUBLISHED';
  priceRwf: number;
  sequentialUnlock: boolean;
  lessonPassPercent: number;
  lessonMaxTrials: number;
  titles: CourseTitleRow[];
}

const blankForm = (): Form => ({
  id: null,
  code: '',
  category: '',
  order: 0,
  status: 'DRAFT',
  priceRwf: 0,
  sequentialUnlock: true,
  lessonPassPercent: 80,
  lessonMaxTrials: 3,
  titles: blankTitles(),
});

const titleOf = (s: AdminCourseSummary) => s.titleEn || s.titleKi || s.titleFr || s.code;

const detailTitle = (d: AdminCourseDetail) =>
  d.titles.find((x) => x.lang === 'EN')?.title ||
  d.titles.find((x) => x.lang === 'KI')?.title ||
  d.titles.find((x) => x.lang === 'FR')?.title ||
  d.code;

export default function AdminCourses() {
  const { t } = useI18n();
  const token = localStorage.getItem('adminToken')!;
  const [rows, setRows] = useState<AdminCourseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // create / edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<Form>(blankForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // lessons + membership editor
  const [manageId, setManageId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminCourseDetail | null>(null);
  const [allLessons, setAllLessons] = useState<AdminLessonSummary[]>([]);
  const [picked, setPicked] = useState<CourseLessonRef[]>([]);
  const [lessonError, setLessonError] = useState('');
  const [savingLessons, setSavingLessons] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.adminCourses(token);
      setRows(res.data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // ---------- meta form ----------

  const openCreate = () => {
    setForm(blankForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = async (row: AdminCourseSummary) => {
    setFormError('');
    setSaving(true);
    try {
      const res = await api.adminCourse(token, row.id);
      const d = res.data;
      const titles = blankTitles();
      for (const t of d.titles) {
        const i = LANGS.indexOf(t.lang);
        if (i >= 0) titles[i] = { lang: t.lang, title: t.title, summary: t.summary ?? '' };
      }
      setForm({
        id: d.id,
        code: d.code,
        category: d.category ?? '',
        order: d.order,
        status: d.status,
        priceRwf: d.priceRwf ?? 0,
        sequentialUnlock: d.sequentialUnlock,
        lessonPassPercent: d.lessonPassPercent,
        lessonMaxTrials: d.lessonMaxTrials,
        titles,
      });
      setFormOpen(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const setTitle = (lang: LangCode, patch: Partial<CourseTitleRow>) =>
    setForm((f) => ({ ...f, titles: f.titles.map((x) => (x.lang === lang ? { ...x, ...patch } : x)) }));

  const save = async () => {
    if (!form.titles.some((t) => t.lang === 'EN' && t.title.trim())) {
      setFormError(t('admin.course.titleRequired'));
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        code: form.code.trim() || undefined,
        category: form.category.trim() || null,
        order: form.order,
        status: form.status,
        priceRwf: form.priceRwf > 0 ? form.priceRwf : null,
        sequentialUnlock: form.sequentialUnlock,
        lessonPassPercent: form.lessonPassPercent,
        lessonMaxTrials: form.lessonMaxTrials,
        titles: form.titles.filter((x) => x.title.trim()).map((x) => ({ lang: x.lang, title: x.title.trim(), summary: x.summary.trim() || null })),
      };
      if (form.id) await api.updateCourse(token, form.id, payload);
      else await api.createCourse(token, payload);
      setFormOpen(false);
      await load();
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (c: AdminCourseSummary) => {
    setError('');
    try {
      await api.updateCourse(token, c.id, { status: c.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async (c: AdminCourseSummary) => {
    if (!window.confirm(t('admin.course.deleteConfirm').replace('{title}', titleOf(c)))) return;
    setError('');
    try {
      await api.deleteCourse(token, c.id);
      if (manageId === c.id) setManageId(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // ---------- lessons ----------

  const openManage = async (id: string) => {
    setManageId(id);
    setDetail(null);
    setLessonError('');
    setSavingLessons(false);
    try {
      const [detailRes, lessonsRes] = await Promise.all([api.adminCourse(token, id), api.adminLessons(token)]);
      setDetail(detailRes.data);
      setAllLessons(lessonsRes.data);
      setPicked(
        detailRes.data.lessonLinks
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((link) => ({
            id: link.lesson.id,
            slug: link.lesson.slug,
            category: link.lesson.category ?? null,
            coverPath: link.lesson.coverPath ?? null,
            status: link.lesson.status,
            title: link.lesson.titles.find((x) => x.lang === 'EN')?.title ?? link.lesson.slug,
            summary: '',
          })),
      );
    } catch (e) {
      setLessonError((e as Error).message);
    }
  };

  const available = useMemo(() => {
    const used = new Set(picked.map((p) => p.id));
    return allLessons.filter((l) => !used.has(l.id));
  }, [allLessons, picked]);

  const addLesson = (l: AdminLessonSummary) =>
    setPicked((items) => [
      ...items,
      {
        id: l.id,
        slug: l.slug,
        category: l.category ?? null,
        coverPath: l.coverPath ?? null,
        status: l.status,
        title: l.titleEn || l.titleKi || l.titleFr || l.slug,
        summary: '',
      },
    ]);

  const moveLesson = (i: number, dir: -1 | 1) =>
    setPicked((items) => {
      const j = i + dir;
      if (j < 0 || j >= items.length) return items;
      const next = [...items];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const saveLessons = async () => {
    if (!manageId) return;
    setSavingLessons(true);
    setLessonError('');
    try {
      await api.saveCourseLessons(token, manageId, picked.map((p) => p.id));
      await Promise.all([openManage(manageId), load()]);
    } catch (e) {
      setLessonError((e as Error).message);
    } finally {
      setSavingLessons(false);
    }
  };

  const statusBadge = (s: AdminCourseSummary['status']) =>
    s === 'PUBLISHED' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600';

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('admin.course.title')}</h1>
          <p className="text-sm text-gray-500">{t('admin.course.subtitle')}</p>
        </div>
        <button className="btn-primary text-sm" onClick={openCreate}>
          + {t('common.add')}
        </button>
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}

      {loading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <div className="card p-10 text-center text-sm text-gray-500">{t('admin.noCourses')}</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3">{t('admin.course.order')}</th>
                <th className="px-4 py-3">{t('admin.lesson.titleCol')}</th>
                <th className="px-4 py-3">{t('admin.course.code')}</th>
                <th className="px-4 py-3">{t('admin.course.lessons')}</th>
                <th className="px-4 py-3">{t('admin.course.exams')}</th>
                <th className="px-4 py-3">{t('admin.course.candidates')}</th>
                <th className="px-4 py-3">{t('admin.price')}</th>
                <th className="px-4 py-3">{t('admin.course.status')}</th>
                <th className="px-4 py-3 text-right">{t('admin.lesson.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-t border-gray-100">
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-500">{c.order}</td>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-gray-900">{titleOf(c)}</span>
                    {c.category && <p className="text-[11px] text-gray-400">{c.category}</p>}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-500">{c.code}</td>
                  <td className="px-4 py-2.5 text-gray-600">{c.lessonCount}</td>
                  <td className="px-4 py-2.5 text-gray-600">{c.examCount}</td>
                  <td className="px-4 py-2.5 text-gray-600">{c.candidateCount}</td>
                  <td className="px-4 py-2.5 text-gray-600">
                    {c.priceRwf && c.priceRwf > 0 ? (
                      `${c.priceRwf.toLocaleString()} RWF`
                    ) : (
                      <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 rounded-full px-2 py-0.5">
                        {t('admin.pricing.free')}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`text-[11px] font-bold rounded-full px-2.5 py-0.5 ${statusBadge(c.status)}`}>
                      {c.status === 'PUBLISHED' ? t('admin.lesson.published') : t('admin.lesson.draft')}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => void openManage(c.id)}>
                        {t('admin.course.lessons')}
                      </button>
                      <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => toggleStatus(c)}>
                        {c.status === 'PUBLISHED' ? t('admin.lesson.unpublish') : t('admin.lesson.publish')}
                      </button>
                      <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => void openEdit(c)}>
                        {t('common.edit')}
                      </button>
                      <button className="btn-ghost !px-2 !py-1 text-xs !text-red-600" onClick={() => remove(c)}>
                        {t('common.delete')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / edit course */}
      {formOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5">
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              {form.id ? t('admin.course.details') : t('admin.course.new')}
            </h3>

            <div className="grid grid-cols-3 gap-3 mb-4">
              <div>
                <label className="label">{t('admin.course.code')}</label>
                <input
                  className="input"
                  value={form.code}
                  placeholder={t('admin.course.codePlaceholder')}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                />
                <p className="text-[10px] text-gray-400 mt-1">{t('admin.course.codeHint')}</p>
              </div>
              <div>
                <label className="label">{t('admin.lesson.category')}</label>
                <input
                  className="input"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
              </div>
              <div>
                <label className="label">{t('admin.course.order')}</label>
                <input
                  className="input"
                  type="number"
                  value={form.order}
                  onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="mb-4 max-w-xs">
              <label className="label">{t('admin.pricing.label')}</label>
              <div className="flex gap-4 mb-2">
                {([0, 1] as const).map((mode) => (
                  <label key={mode} className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="radio"
                      className="h-4 w-4"
                      checked={(form.priceRwf > 0 ? 1 : 0) === mode}
                      onChange={() => setForm({ ...form, priceRwf: mode === 1 ? (form.priceRwf > 0 ? form.priceRwf : 500) : 0 })}
                    />
                    {mode === 0 ? t('admin.pricing.free') : t('admin.pricing.paid')}
                  </label>
                ))}
              </div>
              {form.priceRwf > 0 ? (
                <>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={form.priceRwf}
                    onChange={(e) => setForm({ ...form, priceRwf: Math.max(1, Number(e.target.value) || 1) })}
                  />
                  <p className="text-[10px] text-gray-400 mt-1">{t('admin.pricing.paidHint')}</p>
                </>
              ) : (
                <p className="text-[10px] text-gray-400">{t('admin.pricing.freeHint')}</p>
              )}
            </div>

            <div className="mb-4 rounded-lg border border-gray-200 p-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={form.sequentialUnlock}
                  onChange={(e) => setForm({ ...form, sequentialUnlock: e.target.checked })}
                />
                {t('admin.course.sequentialUnlock')}
              </label>
              <p className="text-[10px] text-gray-400 mt-1 mb-3">{t('admin.course.sequentialHint')}</p>
              <div className="grid grid-cols-2 gap-3 max-w-md">
                <div>
                  <label className="label">{t('admin.course.passPercent')}</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={100}
                    disabled={!form.sequentialUnlock}
                    value={form.lessonPassPercent}
                    onChange={(e) => setForm({ ...form, lessonPassPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                  />
                </div>
                <div>
                  <label className="label">{t('admin.course.maxTrials')}</label>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={20}
                    disabled={!form.sequentialUnlock}
                    value={form.lessonMaxTrials}
                    onChange={(e) => setForm({ ...form, lessonMaxTrials: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })}
                  />
                </div>
              </div>
            </div>

            <div className="mb-4">
              <label className="label">{t('admin.course.status')}</label>
              <div className="flex gap-3">
                {(['DRAFT', 'PUBLISHED'] as const).map((s) => (
                  <label key={s} className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="radio"
                      className="h-4 w-4"
                      checked={form.status === s}
                      onChange={() => setForm({ ...form, status: s })}
                    />
                    {s === 'PUBLISHED' ? t('admin.lesson.published') : t('admin.lesson.draft')}
                  </label>
                ))}
              </div>
            </div>

            <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">{t('admin.lesson.translations')}</p>
            <div className="space-y-3">
              {form.titles.map((row) => (
                <div key={row.lang} className="border border-gray-200 rounded-lg p-3">
                  <p className="text-xs font-bold text-gray-500 mb-2">{row.lang}</p>
                  <input
                    className="input"
                    placeholder={t('admin.lesson.titlePlaceholder')}
                    value={row.title}
                    onChange={(e) => setTitle(row.lang, { title: e.target.value })}
                  />
                  <textarea
                    className="input !h-14 resize-y mt-2"
                    placeholder={t('admin.lesson.summary')}
                    value={row.summary}
                    onChange={(e) => setTitle(row.lang, { summary: e.target.value })}
                  />
                </div>
              ))}
            </div>

            {formError && <p className="text-xs text-red-600 mt-3">{formError}</p>}

            <div className="flex justify-end gap-2 mt-5">
              <button className="btn-secondary text-sm" onClick={() => setFormOpen(false)}>
                {t('common.cancel')}
              </button>
              <button className="btn-primary text-sm" disabled={saving} onClick={() => void save()}>
                {saving ? '…' : t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lessons + exams + candidates */}
      {manageId && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50" onClick={() => setManageId(null)}>
          <div className="card w-full max-w-4xl max-h-[88vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-lg font-bold text-gray-900">{t('admin.course.details')}</h3>
              <button className="text-gray-400 hover:text-gray-600 text-xl" onClick={() => setManageId(null)}>×</button>
            </div>
            {detail && (
              <p className="text-sm text-gray-500 mb-4">
                {detailTitle(detail)}{' '}
                <span className="font-mono text-xs text-gray-400">({detail.code})</span>
              </p>
            )}

            {!detail ? (
              <Spinner />
            ) : (
              <div className="grid lg:grid-cols-2 gap-6">
                {/* Lessons */}
                <section>
                  <h4 className="text-sm font-bold text-gray-900 mb-1">{t('admin.course.lessons')}</h4>
                  <p className="text-[11px] text-gray-500 mb-3">{t('admin.course.lessonsHint')}</p>

                  <div className="space-y-1.5 mb-4">
                    {picked.length === 0 && <p className="text-xs text-gray-400">{t('admin.exam.selectedEmpty')}</p>}
                    {picked.map((l, i) => (
                      <div key={l.id} className="flex items-center gap-2 border border-gray-200 rounded-lg px-2.5 py-2">
                        <span className="text-[11px] font-bold text-gray-400 w-5">{i + 1}</span>
                        <span className="text-sm text-gray-800 truncate flex-1">{l.title}</span>
                        <button className="btn-ghost !px-1.5 !py-0.5 text-xs" onClick={() => moveLesson(i, -1)} disabled={i === 0}>↑</button>
                        <button className="btn-ghost !px-1.5 !py-0.5 text-xs" onClick={() => moveLesson(i, 1)} disabled={i === picked.length - 1}>↓</button>
                        <button
                          className="btn-ghost !px-1.5 !py-0.5 text-xs !text-red-600"
                          onClick={() => setPicked((items) => items.filter((_, idx) => idx !== i))}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>

                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">{t('admin.course.allLessons')}</p>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {available.length === 0 && <p className="text-xs text-gray-400">{t('admin.course.noLessonsAvailable')}</p>}
                    {available.map((l) => (
                      <div key={l.id} className="flex items-center gap-2 rounded-lg border border-dashed border-gray-300 px-2.5 py-2">
                        <span className="text-sm text-gray-600 truncate flex-1">{l.titleEn || l.titleKi || l.slug}</span>
                        <button className="btn-secondary !px-2 !py-0.5 text-[11px]" onClick={() => addLesson(l)}>
                          {t('admin.course.addLesson')}
                        </button>
                      </div>
                    ))}
                  </div>

                  {lessonError && <p className="text-xs text-red-600 mt-3">{lessonError}</p>}
                  <button className="btn-primary text-sm mt-4" disabled={savingLessons} onClick={() => void saveLessons()}>
                    {savingLessons ? '…' : t('admin.course.saveLessons')}
                  </button>
                </section>

                {/* Exams + candidates */}
                <section className="space-y-6">
                  <div>
                    <h4 className="text-sm font-bold text-gray-900 mb-1">{t('admin.course.exams')}</h4>
                    <p className="text-[11px] text-gray-500 mb-3">{t('admin.course.examsHint')}</p>
                    {detail.exams.length === 0 ? (
                      <p className="text-xs text-gray-400">{t('admin.noExams')}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {detail.exams.map((e) => (
                          <div key={e.id} className="flex items-center gap-2 border border-gray-200 rounded-lg px-2.5 py-2">
                            <span className="text-sm text-gray-800 truncate flex-1">{e.title}</span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600">{e.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-gray-900 mb-3">{t('admin.course.candidates')}</h4>
                    {detail.candidates.length === 0 ? (
                      <p className="text-xs text-gray-400">{t('admin.course.candidatesEmpty')}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {detail.candidates.map((c) => (
                          <div key={c.id} className="flex items-center gap-2.5 border border-gray-200 rounded-lg px-2.5 py-2">
                            {c.photoPath ? (
                              <img src={c.photoPath} alt="" className="h-7 w-7 rounded-full object-cover" />
                            ) : (
                              <div className="h-7 w-7 rounded-full bg-gray-100 flex items-center justify-center text-[10px] font-bold text-gray-500">
                                {c.firstName[0]}{c.lastName[0]}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-sm text-gray-800 truncate">{c.firstName} {c.lastName}</p>
                              <p className="text-[10px] text-gray-400 font-mono">{c.nationalId}</p>
                            </div>
                            {c.assignedExamId && (
                              <span className="text-[10px] font-bold text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                                {t('admin.assignedTo')}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
