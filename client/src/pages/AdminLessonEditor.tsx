import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import { headingLevel, stripHeading } from '../lib/richText';
import type { LessonBlockContentRow, LessonBlockImageRow, LessonBlockRow, LessonTitleRow, Question } from '../api/types';

const LANGS = ['EN', 'KI', 'FR'] as const;
type Lang = (typeof LANGS)[number];

interface QuizRow {
  questionId: string;
  number: number;
  label: string;
}

/** The lesson's graded exam, as edited in the lesson editor (one per lesson). */
interface ExamForm {
  title: string;
  description: string;
  timerMinutes: number;
  passPercent: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
}

interface LessonForm {
  id: string;
  slug: string;
  category: string;
  order: number;
  status: 'DRAFT' | 'PUBLISHED';
  coverPath: string | null;
  coverFile: File | null;
  titles: LessonTitleRow[];
}

const emptyContents = (): LessonBlockContentRow[] =>
  LANGS.map((lang) => ({ lang, heading: '', body: '', videoUrl: '' }));

const emptyCaptions = (): LessonBlockImageRow['captions'] => LANGS.map((lang) => ({ lang, caption: '' }));

const emptyBlock = (order: number): LessonBlockRow => ({
  order,
  imagePath: null,
  videoPath: null,
  images: [],
  contents: emptyContents(),
});

export default function AdminLessonEditor() {
  const { t } = useI18n();
  const { id } = useParams();
  const token = localStorage.getItem('adminToken')!;

  const [form, setForm] = useState<LessonForm | null>(null);
  const [blocks, setBlocks] = useState<LessonBlockRow[]>([]);
  const [decks, setDecks] = useState<Partial<Record<Lang, { path: string; pdfPath: string | null }>>>({});
  const [deckBusy, setDeckBusy] = useState<Lang | null>(null);
  const [quiz, setQuiz] = useState<QuizRow[]>([]);
  const [exam, setExam] = useState<ExamForm | null>(null);
  const [examQuestions, setExamQuestions] = useState<QuizRow[]>([]);
  const [examDirty, setExamDirty] = useState(false);
  const [savingExam, setSavingExam] = useState(false);
  const [examSearch, setExamSearch] = useState('');
  const [examResults, setExamResults] = useState<Question[]>([]);
  const [examSearching, setExamSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [activeBlock, setActiveBlock] = useState<number>(0);
  const [activeLang, setActiveLang] = useState<Lang>('EN');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Question[]>([]);
  const [searching, setSearching] = useState(false);
  const [resultsTotal, setResultsTotal] = useState(0);
  const [resultsHasMore, setResultsHasMore] = useState(false);
  const [resultsPage, setResultsPage] = useState(1);
  const [quizBulkBusy, setQuizBulkBusy] = useState(false);
  const [examResultsTotal, setExamResultsTotal] = useState(0);
  const [examResultsHasMore, setExamResultsHasMore] = useState(false);
  const [examResultsPage, setExamResultsPage] = useState(1);
  const [examBulkBusy, setExamBulkBusy] = useState(false);
  const coverRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const labelOf = (q: Question) => {
    const en = q.contents.find((c) => c.lang === 'EN') ?? q.contents[0];
    const text = (en?.text ?? '').replace(/\s+/g, ' ').trim();
    return `Q${q.number} — ${text.slice(0, 80)}${text.length > 80 ? '…' : ''}`;
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.adminLesson(token, id!);
      const lesson = res.data as {
        id: string;
        slug: string;
        category?: string | null;
        coverPath?: string | null;
        order: number;
        status: 'DRAFT' | 'PUBLISHED';
        titles: { lang: string; title: string; summary: string | null }[];
        decks?: { lang: string; path: string; pdfPath: string | null }[];
        blocks: {
          id: string;
          order: number;
          imagePath: string | null;
          videoPath: string | null;
          presentationPath?: string | null;
          presentationPdfPath?: string | null;
          images?: {
            id: string;
            path: string;
            captions: { lang: string; caption: string | null }[];
          }[];
          contents: { lang: string; heading: string | null; body: string | null; videoUrl: string | null }[];
        }[];
        quizItems: { questionId: string }[];
        exam: {
          id: string;
          title: string;
          description?: string | null;
          timerMinutes: number;
          passPercent: number;
          numQuestions: number;
          shuffleQuestions: boolean;
          shuffleOptions: boolean;
          status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
          questions: { questionId: string }[];
        } | null;
      };

      const titles: LessonTitleRow[] = LANGS.map((lang) => ({ lang, title: '', summary: '' }));
      for (const row of lesson.titles) {
        const i = LANGS.indexOf(row.lang as Lang);
        if (i >= 0) titles[i] = { lang: row.lang as Lang, title: row.title, summary: row.summary ?? '' };
      }

      setForm({
        id: lesson.id,
        slug: lesson.slug,
        category: lesson.category ?? '',
        order: lesson.order,
        status: lesson.status,
        coverPath: lesson.coverPath ?? null,
        coverFile: null,
        titles,
      });
      setBlocks(
        (lesson.blocks ?? []).map((b) => {
          // a block saved before multi-images kept a single imagePath — show it as image #1
          const images: LessonBlockImageRow[] = b.images?.length
            ? b.images.map((img) => ({
                id: img.id,
                path: img.path,
                captions: LANGS.map((lang) => ({
                  lang,
                  caption: img.captions.find((c) => c.lang === lang)?.caption ?? '',
                })),
              }))
            : b.imagePath
              ? [{ path: b.imagePath, captions: emptyCaptions() }]
              : [];
          return {
            id: b.id,
            order: b.order,
            imagePath: b.imagePath,
            videoPath: b.videoPath,
            presentationPath: b.presentationPath ?? null,
            presentationPdfPath: b.presentationPdfPath ?? null,
            images,
            contents: LANGS.map((lang) => {
              const c = b.contents.find((x) => x.lang === lang);
              return { lang, heading: c?.heading ?? '', body: c?.body ?? '', videoUrl: c?.videoUrl ?? '' };
            }),
          };
        }),
      );

      const quizIds = lesson.quizItems ?? [];
      const exam = lesson.exam ?? null;
      const deckMap: Partial<Record<Lang, { path: string; pdfPath: string | null }>> = {};
      for (const d of lesson.decks ?? []) {
        const i = LANGS.indexOf(d.lang as Lang);
        if (i >= 0) deckMap[d.lang as Lang] = { path: d.path, pdfPath: d.pdfPath };
      }
      setDecks(deckMap);
      const examIds = exam ? exam.questions.map((q) => q.questionId) : [];
      const needBank = quizIds.length > 0 || examIds.length > 0;
      const all = needBank
        ? ((await api.listQuestions(
            token,
            `?${new URLSearchParams({ perPage: '200', lang: 'EN' })}`,
          )).data as Question[])
        : [];
      setQuiz(
        quizIds
          .map((qi) => all.find((q) => q.id === qi.questionId))
          .filter((q): q is Question => Boolean(q))
          .map((q) => ({ questionId: q.id, number: q.number, label: labelOf(q) })),
      );
      if (exam) {
        setExam({
          title: exam.title,
          description: exam.description ?? '',
          timerMinutes: exam.timerMinutes,
          passPercent: exam.passPercent,
          shuffleQuestions: exam.shuffleQuestions,
          shuffleOptions: exam.shuffleOptions,
          status: exam.status,
        });
        setExamQuestions(
          examIds
            .map((qid) => all.find((q) => q.id === qid))
            .filter((q): q is Question => Boolean(q))
            .map((q) => ({ questionId: q.id, number: q.number, label: labelOf(q) })),
        );
      } else {
        setExam(null);
        setExamQuestions([]);
      }
      setExamDirty(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // pre-fill both pickers with the first page of addable questions — only once
  // the lesson's own picked sets are known, so picked items are filtered out
  useEffect(() => {
    if (loading) return;
    void runSearch();
    if (exam) void runExamSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // ---- meta helpers ----
  const setTitle = (lang: Lang, patch: Partial<LessonTitleRow>) =>
    setForm((f) => (f ? { ...f, titles: f.titles.map((x) => (x.lang === lang ? { ...x, ...patch } : x)) } : f));

  // ---- block helpers ----
  const patchBlock = (i: number, patch: Partial<LessonBlockRow>) =>
    setBlocks((bs) => bs.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));

  const patchContent = (i: number, lang: Lang, patch: Partial<LessonBlockContentRow>) =>
    setBlocks((bs) =>
      bs.map((b, idx) =>
        idx === i ? { ...b, contents: b.contents.map((c) => (c.lang === lang ? { ...c, ...patch } : c)) } : b,
      ),
    );

  const contentOf = (i: number, lang: Lang) => blocks[i]?.contents.find((c) => c.lang === lang);

  /** Heading dropdown writes the "#{n} " prefix into the stored heading. */
  const setHeadingLevel = (i: number, lang: Lang, level: number) => {
    const title = stripHeading(contentOf(i, lang)?.heading);
    patchContent(i, lang, { heading: title ? `${'#'.repeat(level)} ${title}` : '' });
  };

  /** H1–H6 toolbar: (re)prefixes the line the caret is on (0 = plain text). */
  const applyBodyHeading = (i: number, lang: Lang, level: number) => {
    const ta = bodyRef.current;
    const cur = contentOf(i, lang)?.body ?? '';
    const start = ta ? ta.selectionStart : cur.length;
    const lineStart = cur.lastIndexOf('\n', start - 1) + 1;
    const nl = cur.indexOf('\n', start);
    const lineEnd = nl === -1 ? cur.length : nl;
    const cleaned = cur.slice(lineStart, lineEnd).replace(/^#{1,6}\s*/, '');
    const prefix = level ? `${'#'.repeat(level)} ` : '';
    const next = cur.slice(0, lineStart) + prefix + cleaned + cur.slice(lineEnd);
    patchContent(i, lang, { body: next });
    requestAnimationFrame(() => {
      if (!ta) return;
      const caret = Math.min(lineStart + prefix.length + Math.max(0, start - lineStart), next.length);
      ta.focus();
      ta.setSelectionRange(caret, caret);
    });
  };

  const moveBlock = (i: number, dir: -1 | 1) =>
    setBlocks((bs) => {
      const j = i + dir;
      if (j < 0 || j >= bs.length) return bs;
      const next = [...bs];
      [next[i], next[j]] = [next[j], next[i]];
      return next.map((b, idx) => ({ ...b, order: idx }));
    });

  const uploadBlockVideo = async (i: number, file: File) => {
    try {
      const up = await api.uploadLessonAsset(token, file);
      patchBlock(i, { videoPath: up.path });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const uploadBlockPresentation = async (i: number, file: File) => {
    const block = blocks[i];
    if (!block?.id) {
      setError(t('admin.lesson.presentationNeedSave'));
      return;
    }
    try {
      const up = await api.uploadLessonPresentation(token, form?.id ?? '', block.id, file);
      patchBlock(i, { presentationPath: up.presentationPath, presentationPdfPath: up.presentationPdfPath });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const removeBlockPresentation = async (i: number) => {
    const block = blocks[i];
    if (!block?.id) return;
    try {
      await api.deleteLessonPresentation(token, form?.id ?? '', block.id);
      patchBlock(i, { presentationPath: null, presentationPdfPath: null });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // ---- whole-lesson decks: one PowerPoint per language (KI/EN/FR) ----
  const uploadDeck = async (lang: Lang, file: File) => {
    if (!form?.id) return;
    setDeckBusy(lang);
    try {
      const up = await api.uploadLessonDeck(token, form.id, lang, file);
      setDecks((d) => ({ ...d, [lang]: { path: up.path, pdfPath: up.pdfPath } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeckBusy(null);
    }
  };

  const removeDeck = async (lang: Lang) => {
    if (!form?.id) return;
    setDeckBusy(lang);
    try {
      await api.deleteLessonDeck(token, form.id, lang);
      setDecks((d) => {
        const next = { ...d };
        delete next[lang];
        return next;
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeckBusy(null);
    }
  };

  // ---- block images: several per block, each with a caption per language ----
  const setImageCaption = (bi: number, ii: number, lang: Lang, caption: string) =>
    setBlocks((bs) =>
      bs.map((b, idx) => {
        if (idx !== bi) return b;
        return {
          ...b,
          images: b.images.map((im, j) => {
            if (j !== ii) return im;
            const captions = im.captions.some((c) => c.lang === lang)
              ? im.captions.map((c) => (c.lang === lang ? { ...c, caption } : c))
              : [...im.captions, { lang, caption }];
            return { ...im, captions };
          }),
        };
      }),
    );

  const moveImage = (bi: number, ii: number, dir: -1 | 1) =>
    setBlocks((bs) =>
      bs.map((b, idx) => {
        if (idx !== bi) return b;
        const j = ii + dir;
        if (j < 0 || j >= b.images.length) return b;
        const images = [...b.images];
        [images[ii], images[j]] = [images[j], images[ii]];
        return { ...b, images };
      }),
    );

  const removeImage = (bi: number, ii: number) =>
    setBlocks((bs) => bs.map((b, idx) => (idx === bi ? { ...b, images: b.images.filter((_, j) => j !== ii) } : b)));

  const addBlockImage = async (bi: number, file: File) => {
    try {
      const up = await api.uploadLessonAsset(token, file);
      setBlocks((bs) =>
        bs.map((b, idx) =>
          idx === bi ? { ...b, images: [...b.images, { path: up.path, captions: emptyCaptions() }] } : b,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // ---- quiz helpers ----
  /** One page of bank questions for the picker — questions already in the
   *  lesson are filtered out so the "+" button is never a dead end. */
  const runSearch = async (page = 1) => {
    setSearching(true);
    try {
      const params = new URLSearchParams({ perPage: '20', lang: 'EN', page: String(page) });
      if (search.trim()) params.set('search', search.trim());
      const res = await api.listQuestions(token, `?${params.toString()}`);
      const raw = res.data as Question[];
      const picked = new Set(quiz.map((q) => q.questionId));
      const fresh = raw.filter((q) => !picked.has(q.id));
      setResultsTotal(res.total);
      setResultsPage(page);
      setResultsHasMore(raw.length === 20);
      setResults((rs) => (page === 1 ? fresh : [...rs, ...fresh.filter((f) => !rs.some((r) => r.id === f.id))]));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  /** Links every question the current search matches — the bank list is paginated at 200. */
  const addAllQuizMatching = async () => {
    const qs = new URLSearchParams({ lang: 'EN', perPage: '200' });
    if (search.trim()) qs.set('search', search.trim());
    setQuizBulkBusy(true);
    setError('');
    try {
      const add: Question[] = [];
      const ids = new Set<string>(quiz.map((q) => q.questionId));
      const first = await api.listQuestions(token, `?${qs.toString()}`);
      for (const q of first.data) if (!ids.has(q.id)) { ids.add(q.id); add.push(q); }
      const pages = Math.ceil(first.total / 200);
      for (let page = 2; page <= pages; page++) {
        qs.set('page', String(page));
        const next = await api.listQuestions(token, `?${qs.toString()}`);
        for (const q of next.data) if (!ids.has(q.id)) { ids.add(q.id); add.push(q); }
      }
      if (add.length > 0) {
        setQuiz((items) => [
          ...items,
          ...add.map((q) => ({ questionId: q.id, number: q.number, label: labelOf(q) })),
        ]);
        const added = new Set(add.map((q) => q.id));
        setResults((rs) => rs.filter((r) => !added.has(r.id)));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setQuizBulkBusy(false);
    }
  };

  const addQuiz = (q: Question) => {
    if (quiz.some((x) => x.questionId === q.id)) return;
    setQuiz((items) => [...items, { questionId: q.id, number: q.number, label: labelOf(q) }]);
    setResults((rs) => rs.filter((r) => r.id !== q.id));
  };

  const moveQuiz = (i: number, dir: -1 | 1) =>
    setQuiz((items) => {
      const j = i + dir;
      if (j < 0 || j >= items.length) return items;
      const next = [...items];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  // ---- exam helpers (the graded exam that unlocks the next lesson) ----
  const patchExam = (patch: Partial<ExamForm>) => {
    setExam((e) => (e ? { ...e, ...patch } : e));
    setExamDirty(true);
  };

  /** One page of bank questions for the exam picker — questions already in
   *  the exam are filtered out so the "+" button is never a dead end. */
  const runExamSearch = async (page = 1) => {
    setExamSearching(true);
    try {
      const params = new URLSearchParams({ perPage: '20', lang: 'EN', page: String(page) });
      if (examSearch.trim()) params.set('search', examSearch.trim());
      const res = await api.listQuestions(token, `?${params.toString()}`);
      const raw = res.data as Question[];
      const picked = new Set(examQuestions.map((q) => q.questionId));
      const fresh = raw.filter((q) => !picked.has(q.id));
      setExamResultsTotal(res.total);
      setExamResultsPage(page);
      setExamResultsHasMore(raw.length === 20);
      setExamResults((rs) => (page === 1 ? fresh : [...rs, ...fresh.filter((f) => !rs.some((r) => r.id === f.id))]));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExamSearching(false);
    }
  };

  /** Links every question the current search matches — the bank list is paginated at 200. */
  const addAllExamMatching = async () => {
    const qs = new URLSearchParams({ lang: 'EN', perPage: '200' });
    if (examSearch.trim()) qs.set('search', examSearch.trim());
    setExamBulkBusy(true);
    setError('');
    try {
      const add: Question[] = [];
      const ids = new Set<string>(examQuestions.map((q) => q.questionId));
      const first = await api.listQuestions(token, `?${qs.toString()}`);
      for (const q of first.data) if (!ids.has(q.id)) { ids.add(q.id); add.push(q); }
      const pages = Math.ceil(first.total / 200);
      for (let page = 2; page <= pages; page++) {
        qs.set('page', String(page));
        const next = await api.listQuestions(token, `?${qs.toString()}`);
        for (const q of next.data) if (!ids.has(q.id)) { ids.add(q.id); add.push(q); }
      }
      if (add.length > 0) {
        setExamQuestions((items) => [
          ...items,
          ...add.map((q) => ({ questionId: q.id, number: q.number, label: labelOf(q) })),
        ]);
        setExamDirty(true);
        const added = new Set(add.map((q) => q.id));
        setExamResults((rs) => rs.filter((r) => !added.has(r.id)));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExamBulkBusy(false);
    }
  };

  const addExamQuestion = (q: Question) => {
    if (examQuestions.some((x) => x.questionId === q.id)) return;
    setExamQuestions((items) => [...items, { questionId: q.id, number: q.number, label: labelOf(q) }]);
    setExamDirty(true);
    setExamResults((rs) => rs.filter((r) => r.id !== q.id));
  };

  const removeExamQuestion = (i: number) => {
    setExamQuestions((items) => items.filter((_, idx) => idx !== i));
    setExamDirty(true);
  };

  const saveExam = async () => {
    if (!form || !exam) return;
    setSavingExam(true);
    setError('');
    setSavedMsg('');
    try {
      await api.saveLessonExam(token, form.id, {
        title: exam.title.trim() || undefined,
        description: exam.description.trim() || null,
        timerMinutes: exam.timerMinutes,
        passPercent: exam.passPercent,
        numQuestions: Math.max(examQuestions.length, 1),
        shuffleQuestions: exam.shuffleQuestions,
        shuffleOptions: exam.shuffleOptions,
        status: exam.status,
        questionIds: examQuestions.map((q) => q.questionId),
      });
      setExamDirty(false);
      setSavedMsg(t('admin.lessonExamSaved'));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingExam(false);
    }
  };

  const deleteExam = async () => {
    if (!form || !window.confirm(t('admin.lessonExamDeleteConfirm'))) return;
    setSavingExam(true);
    setError('');
    try {
      await api.deleteLessonExam(token, form.id);
      setExam(null);
      setExamQuestions([]);
      setExamDirty(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingExam(false);
    }
  };

  // ---- save ----
  const save = async () => {
    if (!form) return;
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      // 1) cover + meta
      let coverPath = form.coverPath;
      if (form.coverFile) coverPath = (await api.uploadLessonAsset(token, form.coverFile)).path;
      await api.updateLesson(token, form.id, {
        slug: form.slug.trim() || form.slug,
        category: form.category.trim() || null,
        order: form.order,
        status: form.status,
        coverPath,
        titles: form.titles
          .filter((x) => x.title.trim())
          .map((x) => ({ lang: x.lang, title: x.title.trim(), summary: x.summary.trim() || null })),
      });
      // 2) blocks (media is uploaded as soon as it is picked, so just save the list)
      const blocksToSave: LessonBlockRow[] = blocks;
      await api.saveLessonBlocks(
        token,
        form.id,
        blocksToSave.map((b, i) => ({
          id: b.id,
          order: i,
          imagePath: b.imagePath ?? null,
          videoPath: b.videoPath ?? null,
          images: b.images.map((im) => ({
            path: im.path,
            captions: im.captions
              .filter((c) => c.caption.trim())
              .map((c) => ({ lang: c.lang, caption: c.caption.trim() })),
          })),
          contents: b.contents.map((c) => ({
            lang: c.lang,
            heading: c.heading.trim() || null,
            body: c.body.trim() || null,
            videoUrl: c.videoUrl.trim() || null,
          })),
        })),
      );
      // 3) quiz
      await api.saveLessonQuiz(
        token,
        form.id,
        quiz.map((q, i) => ({ questionId: q.questionId, order: i })),
      );
      setForm((f) => (f ? { ...f, coverPath, coverFile: null } : f));
      await load();
      setSavedMsg(t('admin.lesson.saved'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-6"><Spinner /></div>;
  if (!form) return <div className="p-6"><div className="card p-6 text-sm text-red-600">{error || '—'}</div></div>;

  const block = blocks[activeBlock];

  return (
    <div className="p-6 max-w-5xl">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <Link to="/admin/lessons" className="text-xs text-gray-500 hover:text-brand-700">
            ← {t('admin.lesson.title')}
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">{form.titles[0].title || form.slug}</h1>
          <p className="text-sm text-gray-500">/{form.slug}</p>
        </div>
        <div className="flex items-center gap-2">
          {savedMsg && <span className="text-xs font-semibold text-emerald-700">{savedMsg}</span>}
          <button
            className="btn-secondary text-sm"
            onClick={() => window.open(`/lessons/${form.slug}`, '_blank')}
          >
            {t('admin.lesson.viewPublic')} ↗
          </button>
          <button className="btn-primary text-sm" disabled={saving} onClick={save}>
            {saving ? '…' : t('admin.lesson.save')}
          </button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}

      {/* ---------------- Lesson details ---------------- */}
      <section className="card p-5 mb-5">
        <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-4">{t('admin.lesson.details')}</h2>

        <div className="grid grid-cols-12 gap-4 mb-5">
          <div className="col-span-6">
            <label className="label">{t('admin.lesson.titleEn')}</label>
            <input
              className="input"
              value={form.titles[0].title}
              onChange={(e) => setTitle('EN', { title: e.target.value })}
            />
          </div>
          <div className="col-span-3">
            <label className="label">{t('admin.lesson.slug')}</label>
            <input className="input font-mono text-xs" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          </div>
          <div className="col-span-3">
            <label className="label">{t('admin.lesson.status')}</label>
            <select
              className="input"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as 'DRAFT' | 'PUBLISHED' })}
            >
              <option value="DRAFT">{t('admin.lesson.draft')}</option>
              <option value="PUBLISHED">{t('admin.lesson.published')}</option>
            </select>
          </div>
          <div className="col-span-4">
            <label className="label">{t('admin.lesson.category')}</label>
            <input
              className="input"
              value={form.category}
              placeholder={t('admin.lesson.categoryPlaceholder')}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
          </div>
          <div className="col-span-2">
            <label className="label">{t('admin.lesson.orderCol')}</label>
            <input
              className="input"
              type="number"
              value={form.order}
              onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
            />
          </div>
          <div className="col-span-6">
            <label className="label">{t('admin.lesson.cover')}</label>
            <input
              ref={coverRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setForm((x) => (x ? { ...x, coverFile: f } : x));
                e.target.value = '';
              }}
            />
            <div className="flex items-center gap-3">
              {form.coverFile ? (
                <img src={URL.createObjectURL(form.coverFile)} alt="" className="h-16 w-24 object-contain border rounded bg-slate-50" />
              ) : form.coverPath ? (
                <img src={form.coverPath} alt="" className="h-16 w-24 object-contain border rounded bg-slate-50" />
              ) : (
                <div className="h-16 w-24 rounded border border-dashed border-gray-300" />
              )}
              <div className="flex flex-col gap-2">
                <button type="button" className="btn-secondary text-xs" onClick={() => coverRef.current?.click()}>
                  {t('admin.q.imageChange')}
                </button>
                {(form.coverPath || form.coverFile) && (
                  <button
                    type="button"
                    className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                    onClick={() => setForm({ ...form, coverPath: null, coverFile: null })}
                  >
                    {t('admin.q.imageRemove')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-gray-100 pt-4">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">{t('admin.lesson.translations')}</p>
          <div className="space-y-3">
            {form.titles.map((row) => (
              <div key={row.lang} className="grid grid-cols-12 gap-3">
                <div className="col-span-2 pt-1">
                  <span className="text-xs font-bold text-gray-500">{row.lang}</span>
                </div>
                <div className="col-span-5">
                  <input
                    className="input"
                    value={row.title}
                    placeholder={t('admin.lesson.titleIn')}
                    onChange={(e) => setTitle(row.lang, { title: e.target.value })}
                  />
                </div>
                <div className="col-span-5">
                  <input
                    className="input"
                    value={row.summary}
                    placeholder={t('admin.lesson.summary')}
                    onChange={(e) => setTitle(row.lang, { summary: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Whole-lesson slides (one deck per language) ---------------- */}
      <section className="card p-5 mb-5">
        <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-1">{t('admin.lesson.deck')}</h2>
        <p className="text-xs text-gray-400 mb-4">{t('admin.lesson.deckHint')}</p>
        <div className="space-y-3">
          {LANGS.map((lang) => {
            const deck = decks[lang];
            return (
              <div key={lang} className="grid grid-cols-12 items-center gap-3">
                <div className="col-span-2">
                  <span className="text-xs font-bold text-gray-500">{lang}</span>
                </div>
                <div className="col-span-6">
                  <div className="h-10 rounded border bg-slate-50 flex items-center px-2 text-[11px] overflow-hidden">
                    <span className="truncate text-gray-500">
                      {deck ? deck.path.split('/').pop() : t('admin.lesson.deckNone')}
                    </span>
                  </div>
                </div>
                <div className="col-span-4 flex items-center gap-2">
                  <label className="btn-secondary text-xs cursor-pointer inline-block text-center">
                    {t('admin.lesson.uploadPresentation')}
                    <input
                      type="file"
                      accept=".ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                      className="hidden"
                      disabled={deckBusy === lang}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadDeck(lang, f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {deck && (
                    <button
                      type="button"
                      className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                      disabled={deckBusy === lang}
                      onClick={() => void removeDeck(lang)}
                    >
                      {t('admin.q.imageRemove')}
                    </button>
                  )}
                  {deckBusy === lang && (
                    <span className="h-4 w-4 shrink-0 rounded-full border-2 border-brand-200 border-t-brand-600 animate-spin" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------------- Content blocks ---------------- */}
      <section className="card p-5 mb-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide">
            {t('admin.lesson.blocks')} ({blocks.length})
          </h2>
          <button className="btn-secondary text-xs" onClick={() => setBlocks((bs) => [...bs, emptyBlock(bs.length)])}>
            + {t('admin.lesson.addBlock')}
          </button>
        </div>

        {blocks.length === 0 ? (
          <p className="text-sm text-gray-500 py-4 text-center">{t('admin.lesson.noBlocks')}</p>
        ) : (
          <>
            <div className="flex gap-2 flex-wrap mb-4">
              {blocks.map((b, i) => (
                <button
                  key={b.id ?? `new-${i}`}
                  onClick={() => setActiveBlock(i)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    i === activeBlock ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-gray-200 text-gray-600'
                  }`}
                >
                  #{i + 1}
                  {b.contents.find((c) => c.lang === 'EN')?.heading ? ` · ${stripHeading(b.contents.find((c) => c.lang === 'EN')!.heading).slice(0, 18)}` : ''}
                </button>
              ))}
            </div>

            {block && (
              <div className="border border-gray-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-bold text-gray-500">
                    {t('admin.lesson.block')} {activeBlock + 1}
                  </p>
                  <div className="flex items-center gap-1">
                    <button className="btn-ghost !px-2 !py-1 text-xs" disabled={activeBlock === 0} onClick={() => moveBlock(activeBlock, -1)}>
                      ↑
                    </button>
                    <button
                      className="btn-ghost !px-2 !py-1 text-xs"
                      disabled={activeBlock === blocks.length - 1}
                      onClick={() => moveBlock(activeBlock, 1)}
                    >
                      ↓
                    </button>
                    <button
                      className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                      onClick={() => {
                        setBlocks((bs) => bs.filter((_, idx) => idx !== activeBlock).map((b, idx) => ({ ...b, order: idx })));
                        setActiveBlock(0);
                      }}
                    >
                      {t('common.delete')}
                    </button>
                  </div>
                </div>

                <div className="flex gap-1 mb-3">
                  {LANGS.map((l) => (
                    <button
                      key={l}
                      onClick={() => setActiveLang(l)}
                      className={`px-2.5 py-1 rounded text-xs font-semibold ${
                        l === activeLang ? 'bg-slate-800 text-white' : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-12 gap-3">
                  <div className="col-span-5">
                    <label className="label">{t('admin.lesson.heading')}</label>
                    <input
                      className="input"
                      value={stripHeading(block.contents.find((c) => c.lang === activeLang)?.heading)}
                      onChange={(e) => {
                        const level = headingLevel(block.contents.find((c) => c.lang === activeLang)?.heading);
                        const title = e.target.value;
                        patchContent(activeBlock, activeLang, { heading: level && title ? `${'#'.repeat(level)} ${title}` : title });
                      }}
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="label">{t('admin.lesson.headingLevel')}</label>
                    <select
                      className="input"
                      value={headingLevel(block.contents.find((c) => c.lang === activeLang)?.heading) ?? 2}
                      onChange={(e) => setHeadingLevel(activeBlock, activeLang, Number(e.target.value))}
                    >
                      {[1, 2, 3, 4, 5, 6].map((lvl) => (
                        <option key={lvl} value={lvl}>{`H${lvl}`}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-4">
                    <label className="label">{t('admin.lesson.videoUrl')}</label>
                    <input
                      className="input text-xs"
                      placeholder="https://youtube.com/…"
                      value={block.contents.find((c) => c.lang === activeLang)?.videoUrl ?? ''}
                      onChange={(e) => patchContent(activeBlock, activeLang, { videoUrl: e.target.value })}
                    />
                  </div>
                  <div className="col-span-12">
                    <label className="label">{t('admin.lesson.body')}</label>
                    <div className="flex items-center gap-1 mb-1.5">
                      {[1, 2, 3, 4, 5, 6].map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          title={t('admin.lesson.headingLevel')}
                          className="px-2 py-0.5 rounded border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                          onClick={() => applyBodyHeading(activeBlock, activeLang, lvl)}
                        >
                          {`H${lvl}`}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="px-2 py-0.5 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-50"
                        onClick={() => applyBodyHeading(activeBlock, activeLang, 0)}
                      >
                        {t('admin.lesson.bodyPlain')}
                      </button>
                      <span className="text-[10px] text-gray-400 ml-1">{t('admin.lesson.headingHint')}</span>
                    </div>
                    <textarea
                      ref={bodyRef}
                      className="input min-h-28"
                      value={block.contents.find((c) => c.lang === activeLang)?.body ?? ''}
                      onChange={(e) => patchContent(activeBlock, activeLang, { body: e.target.value })}
                    />
                  </div>

                  {/* block images — several per block, each with a caption per language */}
                  <div className="col-span-12">
                    <label className="label">
                      {t('admin.lesson.images')} ({block.images.length})
                    </label>
                    <div className="space-y-2">
                      {block.images.map((im, ii) => (
                        <div key={im.id ?? `img-${ii}`} className="flex items-start gap-3 rounded-lg border border-gray-200 p-2">
                          <img src={im.path} alt="" className="h-16 w-24 shrink-0 object-contain border rounded bg-slate-50" />
                          <div className="flex-1 min-w-0">
                            <input
                              className="input text-sm"
                              value={im.captions.find((c) => c.lang === activeLang)?.caption ?? ''}
                              placeholder={t('admin.lesson.captionPlaceholder')}
                              onChange={(e) => setImageCaption(activeBlock, ii, activeLang, e.target.value)}
                            />
                            <p className="text-[10px] text-gray-400 mt-1 truncate">{im.path.split('/').pop()}</p>
                          </div>
                          <div className="flex flex-col gap-1 shrink-0">
                            <button
                              className="btn-ghost !px-2 !py-0.5 text-xs"
                              disabled={ii === 0}
                              onClick={() => moveImage(activeBlock, ii, -1)}
                            >
                              ↑
                            </button>
                            <button
                              className="btn-ghost !px-2 !py-0.5 text-xs"
                              disabled={ii === block.images.length - 1}
                              onClick={() => moveImage(activeBlock, ii, 1)}
                            >
                              ↓
                            </button>
                            <button
                              className="btn-ghost !px-2 !py-0.5 text-xs !text-red-600"
                              onClick={() => removeImage(activeBlock, ii)}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <label className="btn-secondary text-xs cursor-pointer inline-block text-center mt-2">
                      + {t('admin.lesson.addImage')}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void addBlockImage(activeBlock, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <p className="text-[11px] text-gray-400 mt-1">{t('admin.lesson.captionHint')}</p>
                  </div>

                  <div className="col-span-12">
                    <label className="label">{t('admin.lesson.videoFile')}</label>
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-24 rounded border bg-slate-50 flex items-center justify-center text-[11px] text-gray-500">
                        {block.videoPath ? block.videoPath.split('/').pop() : t('common.none')}
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className="btn-secondary text-xs cursor-pointer inline-block text-center">
                          {t('admin.lesson.uploadVideo')}
                          <input
                            type="file"
                            accept="video/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void uploadBlockVideo(activeBlock, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {block.videoPath && (
                          <button
                            type="button"
                            className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                            onClick={() => patchBlock(activeBlock, { videoPath: null })}
                          >
                            {t('admin.q.imageRemove')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                <div className="col-span-12">
                    <label className="label">{t('admin.lesson.presentation')}</label>
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-24 rounded border bg-slate-50 flex items-center justify-center text-[11px] overflow-hidden">
                        <span className="truncate px-1 text-gray-500">
                          {block.presentationPath ? block.presentationPath.split('/').pop() : t('common.none')}
                        </span>
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className="btn-secondary text-xs cursor-pointer inline-block text-center">
                          {t('admin.lesson.uploadPresentation')}
                          <input
                            type="file"
                            accept=".ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void uploadBlockPresentation(activeBlock, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {block.presentationPath && (
                          <button
                            type="button"
                            className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                            onClick={() => void removeBlockPresentation(activeBlock)}
                          >
                            {t('admin.q.imageRemove')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* ---------------- Practice quiz ---------------- */}
      <section className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide">
            {t('admin.lesson.quiz')} ({quiz.length})
          </h2>
          {quiz.length > 0 && (
            <button className="btn-ghost !px-2 !py-1 text-xs !text-red-600" onClick={() => setQuiz([])}>
              {t('admin.lesson.clearQuiz')}
            </button>
          )}
        </div>
        <p className="text-xs text-gray-500 mb-3">{t('admin.lesson.quizHint')}</p>

        <div className="flex gap-2 mb-4">
          <input
            className="input flex-1"
            value={search}
            placeholder={t('admin.lesson.searchPlaceholder')}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runSearch();
            }}
          />
          <button className="btn-secondary text-sm" onClick={() => void runSearch()} disabled={searching}>
            {searching ? '…' : t('common.search')}
          </button>
        </div>

        {results.length > 0 && (
          <>
            <div className="border border-gray-200 rounded-lg mb-2 divide-y divide-gray-100">
              {results.map((q) => (
                <div key={q.id} className="flex items-center gap-3 px-3 py-2">
                  {q.imagePath ? (
                    <img src={q.imagePath} alt="" className="h-8 w-10 object-contain border rounded bg-slate-50" />
                  ) : (
                    <div className="h-8 w-10 rounded border border-dashed border-gray-300" />
                  )}
                  <p className="flex-1 text-xs text-gray-700 truncate">{labelOf(q)}</p>
                  <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => addQuiz(q)}>
                    + {t('admin.lesson.addToQuiz')}
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-3 mb-4 text-xs text-gray-500">
              <span>
                {t('admin.lesson.matchCount')
                  .replace('{shown}', String(results.length))
                  .replace('{total}', String(resultsTotal))}
              </span>
              <div className="flex gap-2">
                {resultsHasMore && (
                  <button
                    className="btn-ghost !px-2 !py-1 text-xs"
                    disabled={searching}
                    onClick={() => void runSearch(resultsPage + 1)}
                  >
                    {searching ? '…' : `↓ ${t('admin.lesson.loadMore')}`}
                  </button>
                )}
                <button className="btn-secondary !px-2 !py-1 text-xs" disabled={quizBulkBusy} onClick={() => void addAllQuizMatching()}>
                  {quizBulkBusy ? '…' : `+ ${t('admin.lesson.addAll')}`}
                </button>
              </div>
            </div>
          </>
        )}

        {quiz.length === 0 ? (
          <p className="text-sm text-gray-500 py-3 text-center">{t('admin.lesson.quizEmpty')}</p>
        ) : (
          <div className="border border-gray-200 rounded-lg divide-y divide-gray-100">
            {quiz.map((q, i) => (
              <div key={q.questionId} className="flex items-center gap-3 px-3 py-2">
                <span className="font-mono text-xs text-gray-400 w-6">{i + 1}</span>
                <p className="flex-1 text-xs text-gray-700 truncate">{q.label}</p>
                <button className="btn-ghost !px-2 !py-1 text-xs" disabled={i === 0} onClick={() => moveQuiz(i, -1)}>
                  ↑
                </button>
                <button className="btn-ghost !px-2 !py-1 text-xs" disabled={i === quiz.length - 1} onClick={() => moveQuiz(i, 1)}>
                  ↓
                </button>
                <button
                  className="btn-ghost !px-2 !py-1 text-xs !text-red-600"
                  onClick={() => setQuiz((items) => items.filter((x) => x.questionId !== q.questionId))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ---------------- Lesson exam (graded, unlocks the next lesson) ---------------- */}
      <section className="card p-5 mt-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide">
            {t('admin.lessonExam')}
          </h2>
          {exam && (
            <button className="btn-ghost !px-2 !py-1 text-xs !text-red-600" disabled={savingExam} onClick={() => void deleteExam()}>
              {t('admin.lessonExamDelete')}
            </button>
          )}
        </div>
        <p className="text-xs text-gray-500 mb-3">{t('admin.lessonExamHint')}</p>

        {!exam ? (
          <div className="py-4 text-center">
            <p className="text-sm text-gray-500 mb-3">{t('admin.lessonExamNone')}</p>
            <button
              className="btn-primary text-sm"
              onClick={() => {
                const enTitle = form?.titles.find((x) => x.lang === 'EN')?.title ?? form?.slug ?? '';
                setExam({
                  title: `${enTitle} — Exam`,
                  description: '',
                  timerMinutes: 30,
                  passPercent: 80,
                  shuffleQuestions: true,
                  shuffleOptions: true,
                  status: 'ACTIVE',
                });
                setExamQuestions([]);
                setExamDirty(true);
              }}
            >
              {t('admin.lessonExamCreate')}
            </button>
          </div>
        ) : (
          <>
            {examDirty && (
              <div className="mb-3 rounded bg-amber-50 border border-amber-200 text-amber-700 text-xs px-3 py-2">
                {t('admin.lessonExamUnsaved')}
              </div>
            )}
            <div className="grid grid-cols-12 gap-3 mb-4">
              <div className="col-span-6">
                <label className="label">{t('admin.exam.titleLabel')}</label>
                <input className="input" value={exam.title} onChange={(e) => patchExam({ title: e.target.value })} />
              </div>
              <div className="col-span-3">
                <label className="label">{t('admin.exam.timerLabel')}</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  value={exam.timerMinutes}
                  onChange={(e) => patchExam({ timerMinutes: Math.max(1, Number(e.target.value) || 1) })}
                />
              </div>
              <div className="col-span-3">
                <label className="label">{t('admin.exam.passLabel')}</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={100}
                  value={exam.passPercent}
                  onChange={(e) => patchExam({ passPercent: Math.min(100, Math.max(1, Number(e.target.value) || 1)) })}
                />
              </div>
              <div className="col-span-12">
                <label className="label">{t('admin.exam.descriptionLabel')}</label>
                <input className="input" value={exam.description} onChange={(e) => patchExam({ description: e.target.value })} />
              </div>
              <div className="col-span-4">
                <label className="label">{t('admin.lessonExamStatus')}</label>
                <select className="input" value={exam.status} onChange={(e) => patchExam({ status: e.target.value as ExamForm['status'] })}>
                  <option value="ACTIVE">{t('admin.lessonExamActive')}</option>
                  <option value="DRAFT">{t('admin.lessonExamDraft')}</option>
                  <option value="CLOSED">{t('admin.lessonExamClosed')}</option>
                </select>
              </div>
              <div className="col-span-4 flex items-end gap-4 pb-2">
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={exam.shuffleQuestions}
                    onChange={(e) => patchExam({ shuffleQuestions: e.target.checked })}
                  />
                  {t('admin.exam.shuffleLabel')}
                </label>
              </div>
              <div className="col-span-4 flex items-end gap-4 pb-2">
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={exam.shuffleOptions}
                    onChange={(e) => patchExam({ shuffleOptions: e.target.checked })}
                  />
                  {t('admin.lessonExamShuffleOptions')}
                </label>
              </div>
            </div>

            <div className="flex gap-2 mb-4">
              <input
                className="input flex-1"
                value={examSearch}
                placeholder={t('admin.lesson.searchPlaceholder')}
                onChange={(e) => setExamSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runExamSearch();
                }}
              />
              <button className="btn-secondary text-sm" onClick={() => void runExamSearch()} disabled={examSearching}>
                {examSearching ? '…' : t('common.search')}
              </button>
            </div>

            {examResults.length > 0 && (
              <>
                <div className="border border-gray-200 rounded-lg mb-2 divide-y divide-gray-100">
                  {examResults.map((q) => (
                    <div key={q.id} className="flex items-center gap-3 px-3 py-2">
                      {q.imagePath ? (
                        <img src={q.imagePath} alt="" className="h-8 w-10 object-contain border rounded bg-slate-50" />
                      ) : (
                        <div className="h-8 w-10 rounded border border-dashed border-gray-300" />
                      )}
                      <p className="flex-1 text-xs text-gray-700 truncate">{labelOf(q)}</p>
                      <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => addExamQuestion(q)}>
                        + {t('admin.lesson.addToQuiz')}
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 mb-4 text-xs text-gray-500">
                  <span>
                    {t('admin.lesson.matchCount')
                      .replace('{shown}', String(examResults.length))
                      .replace('{total}', String(examResultsTotal))}
                  </span>
                  <div className="flex gap-2">
                    {examResultsHasMore && (
                      <button
                        className="btn-ghost !px-2 !py-1 text-xs"
                        disabled={examSearching}
                        onClick={() => void runExamSearch(examResultsPage + 1)}
                      >
                        {examSearching ? '…' : `↓ ${t('admin.lesson.loadMore')}`}
                      </button>
                    )}
                    <button className="btn-secondary !px-2 !py-1 text-xs" disabled={examBulkBusy} onClick={() => void addAllExamMatching()}>
                      {examBulkBusy ? '…' : `+ ${t('admin.lesson.addAll')}`}
                    </button>
                  </div>
                </div>
              </>
            )}

            <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">
              {t('admin.lessonExamQuestions').replace('{n}', String(examQuestions.length))}
            </p>
            {examQuestions.length === 0 ? (
              <p className="text-sm text-gray-500 py-3 text-center">{t('admin.lessonExamQuestionsEmpty')}</p>
            ) : (
              <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 mb-4">
                {examQuestions.map((q, i) => (
                  <div key={q.questionId} className="flex items-center gap-3 px-3 py-2">
                    <span className="font-mono text-xs text-gray-400 w-6">{i + 1}</span>
                    <p className="flex-1 text-xs text-gray-700 truncate">{q.label}</p>
                    <button className="btn-ghost !px-2 !py-1 text-xs !text-red-600" onClick={() => removeExamQuestion(i)}>
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button className="btn-primary text-sm" disabled={savingExam || !examDirty} onClick={() => void saveExam()}>
                {savingExam ? '…' : t('admin.lessonExamSave')}
              </button>
              {examDirty && <span className="text-xs text-amber-600">{t('admin.lessonExamUnsaved')}</span>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}