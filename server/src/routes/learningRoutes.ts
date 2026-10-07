import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { parsePcToken } from '../lib/pcAuth.js';
import { validateBody } from '../middleware/validate.js';
import { buildQuestionPayloads } from '../lib/questionPayload.js';
import { blockImagesDto } from './lessonRoutes.js';

const LANGS = ['KI', 'EN', 'FR'] as const;
type Lang = (typeof LANGS)[number];
type Letter = 'A' | 'B' | 'C' | 'D';

function parseLang(raw: unknown): Lang {
  const v = String(raw || 'EN').toUpperCase();
  return (LANGS as readonly string[]).includes(v) ? (v as Lang) : 'EN';
}

/** Resolve a per-language field with fallback to the first language that has it. */
function pickLang<R extends { lang: string }, K extends keyof R>(rows: R[], lang: Lang, field: K): R[K] | undefined {
  const byLang = new Map<Lang, R>(rows.map((r) => [String(r.lang).toUpperCase() as Lang, r]));
  for (const l of [lang, ...LANGS]) {
    const value = byLang.get(l)?.[field];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return undefined;
}

/**
 * Who is studying: the candidate sitting behind the station's PC token.
 * Every learning route is scoped to this person and their assigned course.
 */
async function learnerOf(req: Parameters<typeof parsePcToken>[0]) {
  const token = parsePcToken(req);
  const pc = await prisma.pc.findUnique({
    where: { code: token.pcCode },
    select: { candidate: { select: { id: true, courseId: true, preferredLang: true } } },
  });
  if (!pc) throw new AppError(401, 'PC not found');
  if (!pc.candidate) throw new AppError(400, 'No candidate is assigned to this PC yet.');
  return pc.candidate;
}

/** The cached LessonProgress counters, as read from the row. */
interface ProgressRow {
  contentRead: boolean;
  answeredCount: number;
  correctCount: number;
  bestPercent: number | null;
  lastPercent: number | null;
  quizAttempts: number;
  completedAt: Date | null;
}

/**
 * A lesson is half "read the content", half "answered the exercise".
 * Exercise questions not yet answered simply count for nothing yet, so the
 * bar can only move forward — and the score shown separately is the real one.
 */
function lessonPercent(p: ProgressRow | undefined, quizCount: number): number {
  if (!p) return 0;
  if (quizCount === 0) return p.contentRead ? 100 : 0;
  const reading = p.contentRead ? 1 : 0;
  const exercise = Math.min(p.answeredCount / quizCount, 1);
  return Math.round(((reading + exercise) / 2) * 100);
}

/**
 * Recompute the cached counters on LessonProgress from the stored answers.
 * Called after every answer/reset so the dashboard never has to aggregate.
 */
async function recomputeProgress(candidateId: string, lessonId: string): Promise<ProgressRow> {
  const [progress, answers, quizCount] = await Promise.all([
    prisma.lessonProgress.upsert({
      where: { candidateId_lessonId: { candidateId, lessonId } },
      update: {},
      create: { candidateId, lessonId },
    }),
    prisma.lessonQuizAnswer.findMany({ where: { candidateId, lessonId } }),
    prisma.lessonQuizItem.count({ where: { lessonId } }),
  ]);

  const answered = answers.filter((a) => a.selectedLetter);
  const correct = answered.filter((a) => a.isCorrect).length;
  const complete = quizCount > 0 && answered.length === quizCount;
  const percent = complete ? Math.round((correct / quizCount) * 100) : null;

  return prisma.lessonProgress.update({
    where: { id: progress.id },
    data: {
      answeredCount: answered.length,
      correctCount: correct,
      lastPercent: percent,
      bestPercent:
        percent !== null && (progress.bestPercent === null || percent > progress.bestPercent) ? percent : progress.bestPercent,
      completedAt: progress.contentRead && complete ? (progress.completedAt ?? new Date()) : progress.completedAt,
    },
  });
}

/** Lesson + progress for one slug, after checking it really is the learner's material. */
async function loadLesson(courseId: string, slug: string) {
  const lesson = await prisma.lesson.findUnique({ where: { slug }, select: { id: true, status: true } });
  if (!lesson || lesson.status !== 'PUBLISHED') throw new AppError(404, 'Lesson not found');
  const link = await prisma.courseLesson.findFirst({
    where: { courseId, lessonId: lesson.id },
    select: { lessonId: true },
  });
  if (!link) throw new AppError(403, 'This lesson is not part of your assigned course.');
  return lesson;
}

function progressDto(p: ProgressRow, quizCount: number) {
  return {
    contentRead: p.contentRead,
    answeredCount: p.answeredCount,
    correctCount: p.correctCount,
    quizCount,
    bestPercent: p.bestPercent,
    lastPercent: p.lastPercent,
    quizAttempts: p.quizAttempts,
    completedAt: p.completedAt,
    percent: lessonPercent(p, quizCount),
  };
}

// ---------------------------------------------------------------------------
// Station learning: /api/pc/course...
// ---------------------------------------------------------------------------

export const learningRouter = Router();

/** The assigned course + every lesson with this candidate's progress on it. */
learningRouter.get('/course', async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    const lang = parseLang(req.query.lang);
    if (!learner.courseId) {
      res.json({ success: true, data: null });
      return;
    }

    const course = await prisma.course.findUnique({
      where: { id: learner.courseId },
      include: {
        titles: true,
        lessonLinks: {
          orderBy: { order: 'asc' },
          include: { lesson: { include: { titles: true, _count: { select: { blocks: true, quizItems: true } } } } },
        },
        exams: {
          where: { status: 'ACTIVE' },
          select: { id: true, title: true, numQuestions: true, timerMinutes: true, passPercent: true },
        },
      },
    });
    if (!course) {
      res.json({ success: true, data: null });
      return;
    }

    const progressRows = await prisma.lessonProgress.findMany({ where: { candidateId: learner.id } });
    const progressByLesson = new Map(progressRows.map((p) => [p.lessonId, p]));

    const lessons = course.lessonLinks
      .filter((l) => l.lesson.status === 'PUBLISHED')
      .map((link, i) => {
        const quizCount = link.lesson._count.quizItems;
        const p = progressByLesson.get(link.lesson.id);
        return {
          position: i + 1,
          id: link.lesson.id,
          slug: link.lesson.slug,
          category: link.lesson.category,
          coverPath: link.lesson.coverPath,
          title: pickLang(link.lesson.titles, lang, 'title') ?? link.lesson.slug,
          summary: pickLang(link.lesson.titles, lang, 'summary') ?? '',
          blockCount: link.lesson._count.blocks,
          quizCount,
          progress: progressDto(
            p ?? {
              contentRead: false,
              answeredCount: 0,
              correctCount: 0,
              bestPercent: null,
              lastPercent: null,
              quizAttempts: 0,
              completedAt: null,
            },
            quizCount,
          ),
        };
      });

    const percent =
      lessons.length === 0
        ? 0
        : Math.round(lessons.reduce((sum, l) => sum + l.progress.percent, 0) / lessons.length);

    res.json({
      success: true,
      data: {
        id: course.id,
        code: course.code,
        category: course.category,
        title: pickLang(course.titles, lang, 'title') ?? course.code,
        summary: pickLang(course.titles, lang, 'summary') ?? '',
        lessons,
        exams: course.exams,
        stats: {
          lessonCount: lessons.length,
          lessonsRead: lessons.filter((l) => l.progress.contentRead).length,
          exercisesDone: lessons.filter((l) => l.quizCount > 0 && l.progress.answeredCount === l.quizCount).length,
          percent,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

/** One lesson: content blocks, practice questions (with the key) and saved answers. */
learningRouter.get('/course/lesson/:slug', async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    const lang = parseLang(req.query.lang);
    if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
    const lessonRef = await loadLesson(learner.courseId, req.params.slug);

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonRef.id },
      include: {
        titles: true,
        blocks: {
          orderBy: { order: 'asc' },
          include: { contents: true, images: { orderBy: { order: 'asc' }, include: { captions: true } } },
        },
        quizItems: { orderBy: { order: 'asc' }, select: { questionId: true } },
      },
    });
    if (!lesson) throw new AppError(404, 'Lesson not found');

    const [questions, saved, progress] = await Promise.all([
      buildQuestionPayloads(lesson.quizItems.map((q) => q.questionId)),
      prisma.lessonQuizAnswer.findMany({ where: { candidateId: learner.id, lessonId: lesson.id } }),
      prisma.lessonProgress.findUnique({ where: { candidateId_lessonId: { candidateId: learner.id, lessonId: lesson.id } } }),
    ]);
    const savedByQuestion = new Map(saved.map((a) => [a.questionId, a]));

    res.json({
      success: true,
      data: {
        id: lesson.id,
        slug: lesson.slug,
        category: lesson.category,
        coverPath: lesson.coverPath,
        title: pickLang(lesson.titles, lang, 'title') ?? lesson.slug,
        summary: pickLang(lesson.titles, lang, 'summary') ?? '',
        blocks: lesson.blocks.map((b) => ({
          id: b.id,
          order: b.order,
          imagePath: b.imagePath,
          videoPath: b.videoPath,
          images: blockImagesDto(b, lang),
          heading: pickLang(b.contents, lang, 'heading') ?? '',
          body: pickLang(b.contents, lang, 'body') ?? '',
          videoUrl: pickLang(b.contents, lang, 'videoUrl') ?? null,
        })),
        quiz: questions.map((q) => ({
          ...q,
          selected: savedByQuestion.get(q.id)?.selectedLetter ?? null,
        })),
        progress: progressDto(
          progress ?? {
            contentRead: false,
            answeredCount: 0,
            correctCount: 0,
            bestPercent: null,
            lastPercent: null,
            quizAttempts: 0,
            completedAt: null,
          },
          questions.length,
        ),
      },
    });
  } catch (err) {
    next(err);
  }
});

/** "I have read the content" — unlocks the completed badge on the dashboard. */
learningRouter.post('/course/lesson/:slug/read', validateBody((v) => z.object({}).passthrough().parse(v)), async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
    const lessonRef = await loadLesson(learner.courseId, req.params.slug);

    const progress = await prisma.lessonProgress.upsert({
      where: { candidateId_lessonId: { candidateId: learner.id, lessonId: lessonRef.id } },
      update: { contentRead: true },
      create: { candidateId: learner.id, lessonId: lessonRef.id, contentRead: true },
    });
    const quizCount = await prisma.lessonQuizItem.count({ where: { lessonId: lessonRef.id } });
    const answered = await prisma.lessonQuizAnswer.count({
      where: { candidateId: learner.id, lessonId: lessonRef.id, selectedLetter: { not: null } },
    });
    if (quizCount === 0 || answered === quizCount) {
      await prisma.lessonProgress.update({
        where: { id: progress.id },
        data: { completedAt: progress.completedAt ?? new Date() },
      });
    }

    const fresh = await recomputeProgress(learner.id, lessonRef.id);
    res.json({ success: true, progress: progressDto(fresh, quizCount) });
  } catch (err) {
    next(err);
  }
});

const answerSchema = z.object({
  questionId: z.string().min(1),
  letter: z.enum(['A', 'B', 'C', 'D']).nullable().optional(),
});

/** Answer (or clear) one practice question; graded instantly against the key. */
learningRouter.post('/course/lesson/:slug/answer', validateBody((v) => answerSchema.parse(v)), async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
    const lessonRef = await loadLesson(learner.courseId, req.params.slug);

    const inQuiz = await prisma.lessonQuizItem.findFirst({
      where: { lessonId: lessonRef.id, questionId: req.body.questionId },
      select: { questionId: true },
    });
    if (!inQuiz) throw new AppError(400, 'That question is not part of this exercise.');

    const question = await prisma.question.findUnique({
      where: { id: req.body.questionId },
      select: { correctLetter: true },
    });
    if (!question) throw new AppError(404, 'Question not found');

    const letter = (req.body.letter ?? null) as Letter | null;
    const isCorrect = letter ? (question.correctLetter ? letter === question.correctLetter : null) : null;

    await prisma.lessonQuizAnswer.upsert({
      where: {
        candidateId_lessonId_questionId: {
          candidateId: learner.id,
          lessonId: lessonRef.id,
          questionId: req.body.questionId,
        },
      },
      update: { selectedLetter: letter, isCorrect, answeredAt: letter ? new Date() : null },
      create: {
        candidateId: learner.id,
        lessonId: lessonRef.id,
        questionId: req.body.questionId,
        selectedLetter: letter,
        isCorrect,
        answeredAt: letter ? new Date() : null,
      },
    });

    const quizCount = await prisma.lessonQuizItem.count({ where: { lessonId: lessonRef.id } });
    const fresh = await recomputeProgress(learner.id, lessonRef.id);
    res.json({ success: true, isCorrect, progress: progressDto(fresh, quizCount) });
  } catch (err) {
    next(err);
  }
});

/** Clear the exercise so the student can practise it again (best score kept). */
learningRouter.post('/course/lesson/:slug/reset', validateBody((v) => z.object({}).passthrough().parse(v)), async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
    const lessonRef = await loadLesson(learner.courseId, req.params.slug);

    await prisma.lessonQuizAnswer.deleteMany({
      where: { candidateId: learner.id, lessonId: lessonRef.id },
    });
    await prisma.lessonProgress.upsert({
      where: { candidateId_lessonId: { candidateId: learner.id, lessonId: lessonRef.id } },
      update: { quizAttempts: { increment: 1 }, answeredCount: 0, correctCount: 0, lastPercent: null },
      create: { candidateId: learner.id, lessonId: lessonRef.id, quizAttempts: 1 },
    });

    const quizCount = await prisma.lessonQuizItem.count({ where: { lessonId: lessonRef.id } });
    const fresh = await recomputeProgress(learner.id, lessonRef.id);
    res.json({ success: true, progress: progressDto(fresh, quizCount) });
  } catch (err) {
    next(err);
  }
});

export default learningRouter;
