import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { parsePcToken } from '../lib/pcAuth.js';
import { validateBody } from '../middleware/validate.js';
import { buildQuestionPayloads } from '../lib/questionPayload.js';
import { blockImagesDto, pickDeck } from './lessonRoutes.js';
import { ensureBlockSlides, ensureDeckSlides, kickBlockSlides, kickDeckSlides } from '../lib/lessonSlides.js';
import { lessonGate } from '../lib/lessonGate.js';
import {
  lessonExamStates,
  lessonExamState,
  startLessonExam,
  saveLessonExamAnswer,
  submitLessonExam,
  practiceLessonExam,
  lessonExamHistory,
} from '../lib/lessonExam.js';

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
  const justCompleted = complete && progress.lastPercent === null;

  return prisma.lessonProgress.update({
    where: { id: progress.id },
    data: {
      answeredCount: answered.length,
      correctCount: correct,
      lastPercent: percent,
      quizAttempts: justCompleted ? progress.quizAttempts + 1 : progress.quizAttempts,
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
          where: { status: 'ACTIVE', lessonId: null },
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
    const examStates = await lessonExamStates(
      learner.id,
      course.lessonLinks.filter((l) => l.lesson.status === 'PUBLISHED').map((l) => l.lesson.id),
    );

    const passPercent = course.lessonPassPercent;
    let prevPassed = true;
    const lessons = course.lessonLinks
      .filter((l) => l.lesson.status === 'PUBLISHED')
      .map((link, i) => {
        const quizCount = link.lesson._count.quizItems;
        const p = progressByLesson.get(link.lesson.id);
        const examState = examStates.get(link.lesson.id) ?? null;
        const passed = examState
          ? examState.passed
          : p
            ? quizCount === 0
              ? p.contentRead
              : p.bestPercent !== null && p.bestPercent >= passPercent
            : false;
        const unlocked = !course.sequentialUnlock || prevPassed;
        prevPassed = passed;

        const baseProgress = progressDto(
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
        );
        const progress = examState
          ? { ...baseProgress, percent: examState.passed ? 100 : baseProgress.contentRead ? 50 : 0 }
          : baseProgress;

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
          exam: examState ? examState.exam : null,
          unlocked,
          passed,
          attemptsUsed: examState ? examState.attemptsUsed : (p?.quizAttempts ?? 0),
          maxTrials: examState ? examState.maxTrials : course.lessonMaxTrials,
          passPercent: examState ? examState.passPercent : passPercent,
          progress,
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
        settings: {
          sequentialUnlock: course.sequentialUnlock,
          lessonPassPercent: course.lessonPassPercent,
          lessonMaxTrials: course.lessonMaxTrials,
        },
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
    const gate = await lessonGate(learner.id, lessonRef.id);
    if (gate.locked) throw new AppError(403, gate.lockedReason ?? 'Lesson locked');

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonRef.id },
      include: {
        titles: true,
        decks: { select: { lang: true, path: true, pdfPath: true } },
        blocks: {
          orderBy: { order: 'asc' },
          include: { contents: true, images: { orderBy: { order: 'asc' }, include: { captions: true } } },
        },
        quizItems: { orderBy: { order: 'asc' }, select: { questionId: true } },
      },
    });
    if (!lesson) throw new AppError(404, 'Lesson not found');

    const [questions, saved, progress, examState] = await Promise.all([
      buildQuestionPayloads(lesson.quizItems.map((q) => q.questionId)),
      prisma.lessonQuizAnswer.findMany({ where: { candidateId: learner.id, lessonId: lesson.id } }),
      prisma.lessonProgress.findUnique({ where: { candidateId_lessonId: { candidateId: learner.id, lessonId: lesson.id } } }),
      lessonExamState(learner.id, lesson.id),
    ]);
    const savedByQuestion = new Map(saved.map((a) => [a.questionId, a]));

    // self-heal: turn a raw .ppt into a previewable PDF in the background
    for (const b of lesson.blocks) {
      if (b.presentationPath && !b.presentationPdfPath) kickBlockSlides(lesson.id, b.id);
    }
    const deck = pickDeck(lesson.decks, lang);
    if (deck && !deck.pdfPath) kickDeckSlides(lesson.id, deck.lang);

    res.json({
      success: true,
      data: {
        id: lesson.id,
        slug: lesson.slug,
        category: lesson.category,
        coverPath: lesson.coverPath,
        title: pickLang(lesson.titles, lang, 'title') ?? lesson.slug,
        summary: pickLang(lesson.titles, lang, 'summary') ?? '',
        // the whole-lesson deck for this language — replaces block content in the reader
        deck,
        blocks: lesson.blocks.map((b) => ({
          id: b.id,
          order: b.order,
          imagePath: b.imagePath,
          videoPath: b.videoPath,
          presentationPath: b.presentationPath,
          presentationPdfPath: b.presentationPdfPath,
          images: blockImagesDto(b, lang),
          heading: pickLang(b.contents, lang, 'heading') ?? '',
          body: pickLang(b.contents, lang, 'body') ?? '',
          videoUrl: pickLang(b.contents, lang, 'videoUrl') ?? null,
        })),
        quiz: questions.map((q) => ({
          ...q,
          selected: savedByQuestion.get(q.id)?.selectedLetter ?? null,
        })),
        gate: {
          courseId: gate.course?.id ?? null,
          courseCode: gate.course?.code ?? null,
          position: gate.position,
          total: gate.total,
          passed: gate.passed,
          attemptsUsed: gate.attemptsUsed,
          maxTrials: gate.maxTrials,
          passPercent: gate.passPercent,
          previousSlug: gate.previousSlug,
        },
        exam: examState,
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
    const gate = await lessonGate(learner.id, lessonRef.id);
    if (gate.locked) throw new AppError(403, gate.lockedReason ?? 'Lesson locked');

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
    const gate = await lessonGate(learner.id, lessonRef.id);
    if (gate.locked) throw new AppError(403, gate.lockedReason ?? 'Lesson locked');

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
    const gate = await lessonGate(learner.id, lessonRef.id);
    if (gate.locked) throw new AppError(403, gate.lockedReason ?? 'Lesson locked');
    if (gate.passed) throw new AppError(403, 'You already passed this lesson.');

    await prisma.lessonQuizAnswer.deleteMany({
      where: { candidateId: learner.id, lessonId: lessonRef.id },
    });
    await prisma.lessonProgress.upsert({
      where: { candidateId_lessonId: { candidateId: learner.id, lessonId: lessonRef.id } },
      update: { answeredCount: 0, correctCount: 0, lastPercent: null },
      create: { candidateId: learner.id, lessonId: lessonRef.id },
    });

    const quizCount = await prisma.lessonQuizItem.count({ where: { lessonId: lessonRef.id } });
    const fresh = await recomputeProgress(learner.id, lessonRef.id);
    res.json({ success: true, progress: progressDto(fresh, quizCount) });
  } catch (err) {
    next(err);
  }
});

/** Slide deck of one block, converted on demand so it previews instead of downloading. */
learningRouter.get('/course/lesson/:slug/blocks/:blockId/slides', async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
    const lessonRef = await loadLesson(learner.courseId, req.params.slug);
    res.json({ success: true, data: await ensureBlockSlides(lessonRef.id, req.params.blockId) });
  } catch (err) {
    next(err);
  }
});

/** Whole-lesson deck of one language (?lang=KI|EN|FR), converted on demand. */
learningRouter.get('/course/lesson/:slug/deck/slides', async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
    const lessonRef = await loadLesson(learner.courseId, req.params.slug);
    res.json({ success: true, data: await ensureDeckSlides(lessonRef.id, parseLang(req.query.lang)) });
  } catch (err) {
    next(err);
  }
});

const lessonExamAnswerSchema = z.object({
  sessionId: z.string().min(1),
  questionId: z.string().min(1),
  letter: z.enum(['A', 'B', 'C', 'D']).nullable().optional(),
  timeRemaining: z.number().int().min(0).optional(),
});

const lessonExamSubmitSchema = z.object({ sessionId: z.string().min(1) });

/** Start (or resume) the graded exam of a lesson. */
learningRouter.post(
  '/course/lesson/:slug/exam/start',
  validateBody((v) => z.object({}).passthrough().parse(v)),
  async (req, res, next) => {
    try {
      const learner = await learnerOf(req);
      if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
      const lessonRef = await loadLesson(learner.courseId, req.params.slug);
      const gate = await lessonGate(learner.id, lessonRef.id);
      if (gate.locked) throw new AppError(403, gate.lockedReason ?? 'Lesson locked');

      const payload = await startLessonExam(learner.id, lessonRef.id, null);
      res.json({ success: true, ...payload });
    } catch (err) {
      next(err);
    }
  },
);

/** Save one answer of the lesson exam attempt. */
learningRouter.post(
  '/course/lesson/:slug/exam/answer',
  validateBody((v) => lessonExamAnswerSchema.parse(v)),
  async (req, res, next) => {
    try {
      const learner = await learnerOf(req);
      if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
      await loadLesson(learner.courseId, req.params.slug);

      const answer = await saveLessonExamAnswer(
        learner.id,
        req.body.sessionId,
        req.body.questionId,
        (req.body.letter ?? null) as Letter | null,
        req.body.timeRemaining,
      );
      res.json({ success: true, answer: { questionId: answer.questionId, selected: answer.selectedLetter } });
    } catch (err) {
      next(err);
    }
  },
);

/** Submit the lesson exam for grading. */
learningRouter.post(
  '/course/lesson/:slug/exam/submit',
  validateBody((v) => lessonExamSubmitSchema.parse(v)),
  async (req, res, next) => {
    try {
      const learner = await learnerOf(req);
      if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
      await loadLesson(learner.courseId, req.params.slug);

      const result = await submitLessonExam(learner.id, req.body.sessionId);
      res.json({ success: true, result });
    } catch (err) {
      next(err);
    }
  },
);

/** Free practice: the exam's questions with answers, no session, no attempt. */
learningRouter.get('/course/lesson/:slug/exam/practice', async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
    const lessonRef = await loadLesson(learner.courseId, req.params.slug);
    res.json({ success: true, data: await practiceLessonExam(lessonRef.id) });
  } catch (err) {
    next(err);
  }
});

/** Past attempts for this lesson's exam (one row per session with marks). */
learningRouter.get('/course/lesson/:slug/exam/history', async (req, res, next) => {
  try {
    const learner = await learnerOf(req);
    if (!learner.courseId) throw new AppError(403, 'You are not assigned to a course yet.');
    const lessonRef = await loadLesson(learner.courseId, req.params.slug);
    res.json({ success: true, data: await lessonExamHistory(learner.id, lessonRef.id) });
  } catch (err) {
    next(err);
  }
});

export default learningRouter;
