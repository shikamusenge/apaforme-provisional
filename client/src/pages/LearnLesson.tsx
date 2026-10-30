import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useI18n } from '../i18n';
import Spinner from '../components/Spinner';
import LessonPresenter from '../components/LessonPresenter';
import type {
  LearnCourse as LearnCourseData,
  LearnLessonDetail,
  LearnProgress,
} from '../api/types';

const emptyProgress: LearnProgress = {
  contentRead: false,
  answeredCount: 0,
  correctCount: 0,
  quizCount: 0,
  bestPercent: null,
  lastPercent: null,
  quizAttempts: 0,
  completedAt: null,
  percent: 0,
};

const token = () => localStorage.getItem('pcToken') ?? '';

/** Station lesson reader: loads the assigned course + one lesson, then hands
 *  everything to the shared LessonPresenter. */
export default function LearnLesson() {
  const { t, lang } = useI18n();
  const { slug } = useParams();
  const navigate = useNavigate();

  const [course, setCourse] = useState<LearnCourseData | null>(null);
  const [lesson, setLesson] = useState<LearnLessonDetail | null>(null);
  const [progress, setProgress] = useState<LearnProgress>(emptyProgress);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(
    (quiet?: boolean) => {
      if (!token()) {
        navigate('/pc', { replace: true });
        return;
      }
      // A quiet reload keeps the reader on screen (e.g. right after an exam
      // attempt) instead of flashing the full-page spinner.
      if (!quiet) setLoading(true);
      setError('');
      Promise.all([api.pcCourse(token(), lang), api.pcCourseLesson(token(), slug!, lang)])
        .then(([courseRes, lessonRes]) => {
          setCourse(courseRes.data);
          setLesson(lessonRes.data);
          setProgress(lessonRes.data.progress ?? emptyProgress);
        })
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false));
    },
    [lang, slug, navigate],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <Spinner />
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">
          {error || t('common.error')}
        </div>
        <button className="btn-secondary text-sm" onClick={() => load()}>
          {t('common.retry') || 'Retry'}
        </button>
      </div>
    );
  }

  return (
    <LessonPresenter
      course={course}
      lesson={lesson}
      progress={progress}
      backHref="/learn"
      lessonHref={(s) => `/learn/${s}`}
      answer={async (questionId, letter) => {
        const res = await api.pcLessonAnswer(token(), slug!, questionId, letter);
        setProgress(res.progress);
        return res.progress;
      }}
      markRead={async () => {
        const res = await api.pcLessonRead(token(), slug!);
        setProgress(res.progress);
        return res.progress;
      }}
      reset={async () => {
        const res = await api.pcLessonReset(token(), slug!);
        setProgress(res.progress);
        return res.progress;
      }}
      examStart={async () => api.pcLessonExamStart(token(), slug!)}
      examAnswer={async (sessionId, questionId, letter, timeRemaining) => {
        await api.pcLessonExamAnswer(token(), slug!, sessionId, questionId, letter, timeRemaining);
      }}
      examSubmit={async (sessionId) => (await api.pcLessonExamSubmit(token(), slug!, sessionId)).result}
      examHistory={async () => (await api.pcLessonExamHistory(token(), slug!)).data}
      onExamFinished={() => load(true)}
      slides={async (lessonSlug, blockId) => (await api.pcLessonSlides(token(), lessonSlug, blockId)).data}
      deckSlides={async () => api.pcLessonDeckSlides(token(), slug!, lang)}
      practice={async () => (await api.pcLessonExamPractice(token(), slug!)).data}
    />
  );
}
