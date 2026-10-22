import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import LanguageSwitcher from '../components/LanguageSwitcher';
import Spinner from '../components/Spinner';
import PresenterView from '../components/PresenterView';
import { RichText, Heading } from '../lib/richText';
import type { ExamQuestionPayload, LessonDetail, LocalizedText } from '../api/types';

const LETTERS = ['A', 'B', 'C', 'D'] as const;
type Letter = (typeof LETTERS)[number];

/** YouTube / Vimeo links become an iframe; anything else plays as a file. */
function videoEmbed(url: string): { kind: 'iframe' | 'file'; src: string } | null {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { kind: 'iframe', src: `https://www.youtube.com/embed/${yt[1]}` };
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return { kind: 'iframe', src: `https://player.vimeo.com/video/${vimeo[1]}` };
  if (/\.(mp4|webm|ogg|mov|m4v)(\?.*)?$/i.test(url)) return { kind: 'file', src: url };
  return { kind: 'iframe', src: url };
}

function Video({ url, path }: { url: string | null | undefined; path: string | null | undefined }) {
  const src = url ?? path;
  if (!src) return null;
  const embed = videoEmbed(src);
  if (!embed) return null;
  if (embed.kind === 'iframe') {
    return (
      <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
        <iframe
          src={embed.src}
          title="lesson video"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
          allowFullScreen
          className="w-full h-full"
        />
      </div>
    );
  }
  return <video src={embed.src} controls preload="metadata" className="w-full rounded-xl bg-black" />;
}

export default function LessonView() {
  const { t, lang } = useI18n();
  const { slug } = useParams();
  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'slides' | 'content' | 'quiz'>('content');

  // practice-quiz state (instant feedback, nothing is stored server-side)
  const [quizIndex, setQuizIndex] = useState(0);
  const [picked, setPicked] = useState<Record<string, Letter>>({});
  /** questions whose answer has already been graded (instant feedback) */
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  const txt = (lt: LocalizedText) => lt[lang] || lt.en || lt.fr || lt.ki;

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    api
      .lesson(slug!, lang)
      .then((res) => {
        const data = res.data as LessonDetail;
        setLesson(data);
        // a whole-lesson deck IS the lesson's content — open on it when present
        setTab(data.deck ? 'slides' : 'content');
        setPicked({});
        setCheckedIds({});
        setQuizIndex(0);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug, lang]);

  useEffect(() => {
    load();
  }, [load]);

  const quiz: ExamQuestionPayload[] = lesson?.quiz ?? [];
  const current = quiz[quizIndex] ?? null;
  const checked = Boolean(current && checkedIds[current.id]);
  const score = useMemo(
    () => Object.entries(picked).filter(([qid, letter]) => quiz.find((q) => q.id === qid)?.correctLetter === letter).length,
    [picked, quiz],
  );
  const finished = quiz.length > 0 && Object.keys(picked).length === quiz.length;

  if (loading) return <div className="min-h-screen bg-slate-50 p-6"><Spinner /></div>;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <Link to="/lessons" className="text-sm text-slate-300 hover:text-white">
            ← {t('lesson.back')}
          </Link>
          <LanguageSwitcher dark className="!mb-0" />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        {error && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 mb-4">{error}</div>}

        {lesson && (
          <>
            {lesson.coverPath && (
              <img src={lesson.coverPath} alt="" className="w-full max-h-56 object-contain rounded-xl border bg-white mb-5" />
            )}
            <div className="flex flex-wrap items-center gap-2 mt-1">
              {lesson.category && (
                <span className="text-[10px] font-bold uppercase tracking-wide text-brand-700 bg-brand-50 rounded-full px-2 py-0.5">
                  {lesson.category}
                </span>
              )}
              <span className="text-[11px] font-semibold text-gray-500 bg-slate-100 rounded-full px-2.5 py-1">
                {t('lesson.blocksCount').replace('{n}', String(lesson.blocks.length))}
              </span>
              <span className="text-[11px] font-semibold text-gray-500 bg-slate-100 rounded-full px-2.5 py-1">
                {t('lesson.quizCount').replace('{n}', String(lesson.quiz.length))}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mt-2">{lesson.title}</h1>
            {lesson.summary && <p className="text-sm text-gray-600 mt-1.5">{lesson.summary}</p>}

            <div className="flex gap-2 mt-5 mb-4">
              {lesson.deck && (
                <button
                  onClick={() => setTab('slides')}
                  className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${tab === 'slides' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}
                >
                  {t('learn.tab.slides')}
                </button>
              )}
              <button
                onClick={() => setTab('content')}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${tab === 'content' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}
              >
                {t('lesson.content')}
              </button>
              {quiz.length > 0 && (
                <button
                  onClick={() => setTab('quiz')}
                  className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${tab === 'quiz' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}
                >
                  {t('lesson.quiz')} ({quiz.length})
                </button>
              )}
            </div>

            {tab === 'slides' && lesson.deck && (
              <section className="card p-5">
                <div className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">
                  {t('learn.tab.slides')}
                </div>
                <PresenterView
                  presentationPath={lesson.deck.path}
                  presentationPdfPath={lesson.deck.pdfPath}
                  resolve={
                    lesson.deck.pdfPath
                      ? undefined
                      : async () => (await api.lessonDeckSlides(slug!, lang))
                  }
                />
              </section>
            )}

            {tab === 'content' &&
              (lesson.blocks.length === 0 ? (
                <div className="card p-8 text-center text-sm text-gray-500">{t('lesson.noContent')}</div>
              ) : (
                <div className="space-y-5">
                  {lesson.blocks.map((b, i) => (
                    <section key={b.id} className="card p-5">
                      {b.heading && (
                        <Heading text={b.heading} className="text-gray-900 mb-2 flex items-start gap-2">
                          <span className="text-brand-500 text-sm font-black mt-1">{i + 1}</span>
                        </Heading>
                      )}
                      {(b.images ?? []).length > 0 && (
                        <div
                          className={`grid gap-3 mb-3 ${
                            (b.images ?? []).length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                          }`}
                        >
                          {(b.images ?? []).map((im) => (
                            <figure key={im.id} className="min-w-0">
                              <img
                                src={im.path}
                                alt={im.caption ?? ''}
                                className="w-full max-h-72 object-contain rounded-lg border bg-slate-50 mx-auto"
                              />
                              {im.caption && (
                                <figcaption className="text-xs text-center text-gray-500 mt-1.5 leading-snug">
                                  {im.caption}
                                </figcaption>
                              )}
                            </figure>
                          ))}
                        </div>
                      )}
                      {b.body && (
                        <RichText text={b.body} className="text-sm text-gray-700 leading-relaxed whitespace-pre-line" />
                      )}
                      <div className="mt-3">
                        <Video url={b.videoUrl} path={b.videoPath} />
                      </div>
                      <PresenterView presentationPath={b.presentationPath} presentationPdfPath={b.presentationPdfPath} />
                      {!b.heading && !b.body && !(b.images ?? []).length && !b.videoUrl && !b.videoPath &&
                        !b.presentationPath && (
                          <p className="text-xs text-gray-400">{t('lesson.emptyBlock')} (#{i + 1})</p>
                        )}
                    </section>
                  ))}
                </div>
              ))}

            {tab === 'quiz' && current && (
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold text-brand-700 bg-brand-50 rounded-full px-3 py-1">
                    {t('lesson.question')} {quizIndex + 1} {t('exam.of')} {quiz.length}
                  </span>
                  <span className="text-xs font-mono text-gray-400">№ {current.number}</span>
                </div>

                {finished && (
                  <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800">
                    {t('lesson.score').replace('{correct}', String(score)).replace('{total}', String(quiz.length))}
                  </div>
                )}

                {current.imagePath && (
                  <div className="mb-4 bg-slate-50 border rounded-xl p-3 flex justify-center">
                    <img src={current.imagePath} alt="" className="max-h-56 object-contain" />
                  </div>
                )}
                <h3 className="text-base font-semibold text-gray-900 mb-4 leading-snug">{txt(current.text)}</h3>

                <div className="space-y-2.5">
                  {LETTERS.map((l) => {
                    const text = txt(current.options[l]);
                    const optImage = current.optionImages?.[l] ?? null;
                    if (!text && !optImage) return null;
                    const chosen = picked[current.id] === l;
                    const isKey = current.correctLetter === l;
                    const cls = !checked
                      ? chosen
                        ? 'border-brand-600 bg-brand-50'
                        : 'border-gray-200 bg-white hover:border-brand-300'
                      : isKey
                        ? 'border-emerald-500 bg-emerald-50'
                        : chosen
                          ? 'border-red-400 bg-red-50'
                          : 'border-gray-200 bg-white opacity-70';
                    return (
                      <button
                        key={l}
                        disabled={checked}
                        onClick={() => setPicked((p) => ({ ...p, [current.id]: l }))}
                        className={`w-full text-left flex items-center gap-3 rounded-xl border-2 px-4 py-2.5 transition-all ${cls}`}
                      >
                        <span
                          className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center font-bold text-sm ${
                            checked && isKey
                              ? 'bg-emerald-600 text-white'
                              : chosen
                                ? 'bg-brand-600 text-white'
                                : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {l}
                        </span>
                        {optImage && (
                          <img src={optImage} alt="" className="h-9 w-11 object-contain border rounded bg-slate-50" />
                        )}
                        {text && <span className="text-sm text-gray-800">{text}</span>}
                        {checked && isKey && <span className="ml-auto text-xs font-bold text-emerald-700">✓</span>}
                        {checked && chosen && !isKey && (
                          <span className="ml-auto text-xs font-bold text-red-600">✗</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between mt-5">
                  <button
                    className="btn-secondary text-sm"
                    disabled={quizIndex === 0}
                    onClick={() => setQuizIndex((i) => i - 1)}
                  >
                    ← {t('exam.prev')}
                  </button>
                  {!checked ? (
                    <button
                      className="btn-primary text-sm"
                      disabled={!picked[current.id]}
                      onClick={() => setCheckedIds((c) => ({ ...c, [current.id]: true }))}
                    >
                      {t('lesson.check')}
                    </button>
                  ) : (
                    <button
                      className="btn-primary text-sm"
                      disabled={quizIndex >= quiz.length - 1}
                      onClick={() => setQuizIndex((i) => i + 1)}
                    >
                      {t('exam.next')} →
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5 mt-4 flex-wrap">
                  {quiz.map((q, i) => {
                    const answered = Boolean(picked[q.id]);
                    return (
                      <button
                        key={q.id}
                        onClick={() => setQuizIndex(i)}
                        className={`h-7 w-7 rounded-md text-xs font-bold ${
                          i === quizIndex
                            ? 'bg-brand-600 text-white'
                            : answered
                              ? 'bg-brand-100 text-brand-800'
                              : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}