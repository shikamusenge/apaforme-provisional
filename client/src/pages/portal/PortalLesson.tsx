import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { studentApi } from '../../api/student';
import { useI18n } from '../../i18n';
import PortalHeader from '../../components/PortalHeader';
import Spinner from '../../components/Spinner';
import LessonPresenter from '../../components/LessonPresenter';
import type { LearnCourse, LearnLessonDetail, LearnProgress } from '../../api/types';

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

/** Portal lesson reader — same presentation as the station, student credentials,
 *  gated by the course purchase. */
export default function PortalLesson() {
  const { t, lang } = useI18n();
  const { slug } = useParams();
  const location = useLocation();
  const courseCode = (location.state as { courseCode?: string } | null)?.courseCode ?? null;

  const [course, setCourse] = useState<LearnCourse | null>(null);
  const [lesson, setLesson] = useState<LearnLessonDetail | null>(null);
  const [progress, setProgress] = useState<LearnProgress>(emptyProgress);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError('');
    const lessonReq = studentApi.lesson(slug!, lang);
    const courseReq = courseCode ? studentApi.course(courseCode, lang).catch(() => null) : Promise.resolve(null);
    Promise.all([lessonReq, courseReq])
      .then(([lessonRes, courseRes]) => {
        setLesson(lessonRes.data);
        setCourse(courseRes?.data ?? null);
        setProgress(lessonRes.data.progress ?? emptyProgress);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug, lang, courseCode]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100">
        <PortalHeader />
        <div className="p-6">
          <Spinner />
        </div>
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="min-h-screen bg-slate-100">
        <PortalHeader />
        <div className="max-w-3xl mx-auto px-4 py-6">
          <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">
            {error || t('common.error')}
          </div>
        </div>
      </div>
    );
  }

  return (
    <LessonPresenter
      course={course}
      lesson={lesson}
      progress={progress}
      backHref={course ? `/portal/course/${course.code}` : '/portal'}
      backLabel={course?.title ?? t('portal.myCourses')}
      lessonHref={(s) => `/portal/lesson/${s}`}
      answer={async (questionId, letter) => {
        const res = await studentApi.lessonAnswer(slug!, questionId, letter);
        setProgress(res.progress);
        return res.progress;
      }}
      markRead={async () => {
        const res = await studentApi.lessonRead(slug!);
        setProgress(res.progress);
        return res.progress;
      }}
      reset={async () => {
        const res = await studentApi.lessonReset(slug!);
        setProgress(res.progress);
        return res.progress;
      }}
    />
  );
}
