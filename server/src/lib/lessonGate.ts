import { prisma } from './prisma.js';
import { lessonExamState } from './lessonExam.js';

export interface LessonGate {
  /** The course that governs unlocking (first published course containing the lesson). */
  course: {
    id: string;
    code: string;
    sequentialUnlock: boolean;
    lessonPassPercent: number;
    lessonMaxTrials: number;
  } | null;
  /** 1-based position among the course's published lessons, when governed by a course. */
  position: number | null;
  total: number | null;
  locked: boolean;
  lockedReason: string | null;
  passed: boolean;
  attemptsUsed: number;
  maxTrials: number;
  passPercent: number;
  previousSlug: string | null;
}

function isQuizPassed(
  progress: { bestPercent: number | null; contentRead: boolean } | undefined,
  quizCount: number,
  passPercent: number,
): boolean {
  if (!progress) return false;
  if (quizCount === 0) return progress.contentRead;
  return progress.bestPercent !== null && progress.bestPercent >= passPercent;
}

/**
 * Whether one lesson is passed: its graded exam wins when the lesson has one,
 * otherwise the legacy practice-quiz rule applies.
 */
async function lessonPassed(
  candidateId: string,
  lessonId: string,
  quizCount: number,
  passPercent: number,
): Promise<{ passed: boolean; attemptsUsed: number; passPercent: number }> {
  const exam = await lessonExamState(candidateId, lessonId);
  if (exam) {
    return { passed: exam.passed, attemptsUsed: exam.attemptsUsed, passPercent: exam.passPercent };
  }
  const progress = await prisma.lessonProgress.findUnique({
    where: { candidateId_lessonId: { candidateId, lessonId } },
    select: { bestPercent: true, contentRead: true, quizAttempts: true },
  });
  return {
    passed: isQuizPassed(progress ?? undefined, quizCount, passPercent),
    attemptsUsed: progress?.quizAttempts ?? 0,
    passPercent,
  };
}

/**
 * Sequential-unlock gate shared by the student portal and the exam station.
 * A lesson opens only once the previous published lesson of its course is
 * passed; it locks again once the allowed attempts are used without a pass.
 */
export async function lessonGate(candidateId: string, lessonId: string): Promise<LessonGate> {
  const links = await prisma.courseLesson.findMany({
    where: { lessonId },
    orderBy: [{ course: { order: 'asc' } }, { order: 'asc' }],
    include: {
      course: {
        select: { id: true, code: true, status: true, sequentialUnlock: true, lessonPassPercent: true, lessonMaxTrials: true },
      },
    },
  });
  const gov = links.find((l) => l.course.status === 'PUBLISHED')?.course ?? null;

  const examState = await lessonExamState(candidateId, lessonId);

  if (!gov) {
    return {
      course: null,
      position: null,
      total: null,
      locked: false,
      lockedReason: null,
      passed: examState
        ? examState.passed
        : isQuizPassed(
            (
              await prisma.lessonProgress.findUnique({
                where: { candidateId_lessonId: { candidateId, lessonId } },
                select: { bestPercent: true, contentRead: true },
              })
            ) ?? undefined,
            await quizCount(lessonId),
            80,
          ),
      attemptsUsed: examState?.attemptsUsed ?? 0,
      maxTrials: 0,
      passPercent: examState?.passPercent ?? 80,
      previousSlug: null,
    };
  }

  const siblings = await prisma.courseLesson.findMany({
    where: { courseId: gov.id, lesson: { status: 'PUBLISHED' } },
    orderBy: { order: 'asc' },
    select: { lesson: { select: { id: true, slug: true, _count: { select: { quizItems: true } } } } },
  });
  const idx = siblings.findIndex((s) => s.lesson.id === lessonId);
  const quizTotal = siblings[idx]?.lesson._count.quizItems ?? (await quizCount(lessonId));

  const own = await lessonPassed(candidateId, lessonId, quizTotal, gov.lessonPassPercent);
  const passed = own.passed;
  const attemptsUsed = own.attemptsUsed;
  const passPercent = own.passPercent;
  const maxTrials = examState ? examState.maxTrials : gov.lessonMaxTrials;

  let locked = false;
  let lockedReason: string | null = null;
  let previousSlug: string | null = null;
  if (gov.sequentialUnlock && idx > 0 && !passed) {
    const prev = siblings[idx - 1];
    previousSlug = prev.lesson.slug;
    const prevPassed = await lessonPassed(
      candidateId,
      prev.lesson.id,
      prev.lesson._count.quizItems,
      gov.lessonPassPercent,
    );
    if (!prevPassed.passed) {
      locked = true;
      lockedReason = 'Pass the previous lesson to unlock this one.';
    }
  }
  if (!passed && maxTrials > 0 && attemptsUsed >= maxTrials) {
    locked = true;
    lockedReason = 'You have used all your attempts. Ask an administrator to reset this lesson.';
  }

  return {
    course: {
      id: gov.id,
      code: gov.code,
      sequentialUnlock: gov.sequentialUnlock,
      lessonPassPercent: gov.lessonPassPercent,
      lessonMaxTrials: gov.lessonMaxTrials,
    },
    position: idx >= 0 ? idx + 1 : null,
    total: siblings.length,
    locked,
    lockedReason,
    passed,
    attemptsUsed,
    maxTrials,
    passPercent,
    previousSlug,
  };
}

async function quizCount(lessonId: string): Promise<number> {
  return prisma.lessonQuizItem.count({ where: { lessonId } });
}
