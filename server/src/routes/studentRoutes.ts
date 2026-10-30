import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { validateBody } from '../middleware/validate.js';
import { requireStudent, type AuthedRequest } from '../middleware/auth.js';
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
import { availableProviders, gatewayFor } from '../lib/payments/index.js';
import { markPaymentFailed, markPaymentPaid } from '../lib/payments/fulfil.js';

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

function signStudentToken(candidateId: string): string {
  return jwt.sign({ candidateId, role: 'student' }, config.jwtSecret, { expiresIn: '7d' });
}

function normalizePhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!/^0\d{9}$/.test(digits)) throw new AppError(400, 'Enter a valid Rwandan phone number, e.g. 0781234567.');
  return digits;
}

// ---------------------------------------------------------------------------
// Progress helpers (same semantics as the station learning endpoints)
// ---------------------------------------------------------------------------

interface ProgressRow {
  contentRead: boolean;
  answeredCount: number;
  correctCount: number;
  bestPercent: number | null;
  lastPercent: number | null;
  quizAttempts: number;
  completedAt: Date | null;
}

function lessonPercent(p: ProgressRow | undefined, quizCount: number): number {
  if (!p) return 0;
  if (quizCount === 0) return p.contentRead ? 100 : 0;
  const reading = p.contentRead ? 1 : 0;
  const exercise = Math.min(p.answeredCount / quizCount, 1);
  return Math.round(((reading + exercise) / 2) * 100);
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
  // Count one attempt each time a run is first completed (reset clears lastPercent).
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

// ---------------------------------------------------------------------------
// Access rules
// ---------------------------------------------------------------------------

/** True when the course is free or the student owns it. */
async function hasCourseAccess(candidateId: string, course: { id: string; priceRwf: number | null }): Promise<boolean> {
  if (!course.priceRwf || course.priceRwf <= 0) return true;
  const row = await prisma.courseAccess.findUnique({
    where: { courseId_candidateId: { courseId: course.id, candidateId } },
    select: { id: true },
  });
  return Boolean(row);
}

/**
 * A lesson is readable when every course that contains it is either free or
 * owned; a lesson in no course at all is public material (demo lessons).
 */
async function lessonReadable(candidateId: string, lessonId: string): Promise<boolean> {
  const links = await prisma.courseLesson.findMany({
    where: { lessonId },
    select: { course: { select: { id: true, priceRwf: true } } },
  });
  const paid = links.map((l) => l.course).filter((c) => (c.priceRwf ?? 0) > 0);
  if (paid.length === 0) return true;
  const owned = await prisma.courseAccess.findFirst({
    where: { candidateId, courseId: { in: paid.map((c) => c.id) } },
    select: { id: true },
  });
  return Boolean(owned);
}

/** PUBLISHED lesson by slug, gated on the student's access. */
async function loadLesson(candidateId: string, slug: string) {
  const lesson = await prisma.lesson.findUnique({ where: { slug }, select: { id: true, status: true } });
  if (!lesson || lesson.status !== 'PUBLISHED') throw new AppError(404, 'Lesson not found');
  if (!(await lessonReadable(candidateId, lesson.id))) {
    throw new AppError(403, 'Buy this course in the portal to open its lessons.');
  }
  return lesson;
}

// ---------------------------------------------------------------------------
// Payment DTO
// ---------------------------------------------------------------------------

const paymentSelect = {
  id: true,
  candidateId: true,
  providerRef: true,
  kind: true,
  courseId: true,
  examId: true,
  trials: true,
  amount: true,
  provider: true,
  status: true,
  phoneNumber: true,
  note: true,
  createdAt: true,
  paidAt: true,
  course: { select: { titles: true } },
  exam: { select: { title: true, courseId: true } },
} as const;

type PaymentRow = {
  id: string;
  kind: string;
  courseId: string | null;
  examId: string | null;
  trials: number;
  amount: number;
  provider: string;
  status: string;
  phoneNumber: string | null;
  note: string | null;
  createdAt: Date;
  paidAt: Date | null;
  course: { titles: { lang: string; title: string }[] } | null;
  exam: { title: string; courseId: string | null } | null;
};

function paymentDto(p: PaymentRow, lang: Lang) {
  return {
    id: p.id,
    kind: p.kind,
    trials: p.trials,
    amount: p.amount,
    currency: config.payment.currency,
    provider: p.provider,
    status: p.status,
    phoneNumber: p.phoneNumber,
    note: p.note,
    courseTitle: p.course ? (pickLang(p.course.titles, lang, 'title') ?? '') : null,
    examTitle: p.exam?.title ?? null,
    createdAt: p.createdAt,
    paidAt: p.paidAt,
  };
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export const studentRouter = Router();

// ---------- account ----------

const registerSchema = z.object({
  phone: z.string().min(8).max(20),
  password: z.string().min(6).max(200),
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  middleName: z.string().max(80).optional().nullable(),
  nationalId: z.string().min(4).max(30),
  preferredLang: z.enum(['KI', 'EN', 'FR']).optional(),
});

studentRouter.post('/register', validateBody((v) => registerSchema.parse(v)), async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const clash = await prisma.candidate.findFirst({ where: { OR: [{ phone }, { nationalId: req.body.nationalId }] } });
    if (clash) {
      throw new AppError(
        409,
        clash.phone === phone ? 'An account with this phone number already exists.' : 'An account with this national ID already exists.',
      );
    }
    const candidate = await prisma.candidate.create({
      data: {
        phone,
        passwordHash: await bcrypt.hash(req.body.password, 10),
        firstName: req.body.firstName.trim(),
        lastName: req.body.lastName.trim(),
        middleName: req.body.middleName?.trim() || null,
        nationalId: req.body.nationalId.trim(),
        preferredLang: req.body.preferredLang ?? 'KI',
      },
    });
    res.status(201).json({ success: true, token: signStudentToken(candidate.id), student: studentDto(candidate) });
  } catch (err) {
    next(err);
  }
});

const loginSchema = z.object({ phone: z.string().min(8).max(20), password: z.string().min(1) });

studentRouter.post('/login', validateBody((v) => loginSchema.parse(v)), async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const candidate = await prisma.candidate.findUnique({ where: { phone } });
    if (!candidate?.passwordHash) throw new AppError(401, 'Wrong phone number or password.');
    const ok = await bcrypt.compare(req.body.password, candidate.passwordHash);
    if (!ok) throw new AppError(401, 'Wrong phone number or password.');
    if (candidate.status === 'BLOCKED') throw new AppError(403, 'This account is blocked. Contact the centre.');
    res.json({ success: true, token: signStudentToken(candidate.id), student: studentDto(candidate) });
  } catch (err) {
    next(err);
  }
});

function studentDto(c: {
  id: string;
  firstName: string;
  lastName: string;
  middleName: string | null;
  phone: string | null;
  nationalId: string;
  preferredLang: string;
  status: string;
  purchasedTrials: number;
}) {
  return {
    id: c.id,
    firstName: c.firstName,
    lastName: c.lastName,
    middleName: c.middleName,
    phone: c.phone,
    nationalId: c.nationalId,
    preferredLang: c.preferredLang,
    status: c.status,
    purchasedTrials: c.purchasedTrials,
  };
}

studentRouter.use(requireStudent);

async function studentOf(req: AuthedRequest) {
  const candidate = await prisma.candidate.findUnique({ where: { id: req.candidateId! } });
  if (!candidate) throw new AppError(401, 'Account no longer exists');
  return candidate;
}

studentRouter.get('/me', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    res.json({ success: true, data: studentDto(student) });
  } catch (err) {
    next(err);
  }
});

// ---------- my courses & lessons ----------

studentRouter.get('/courses', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lang = parseLang(req.query.lang);
    const courses = await prisma.course.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: {
        titles: true,
        _count: { select: { lessonLinks: true } },
        exams: { where: { status: 'ACTIVE', lessonId: null }, select: { id: true, priceRwf: true } },
      },
    });
    const accessRows = await prisma.courseAccess.findMany({ where: { candidateId: student.id } });
    const owned = new Set(accessRows.map((a) => a.courseId));

    const data = await Promise.all(
      courses.map(async (c) => {
        const free = !c.priceRwf || c.priceRwf <= 0;
        const hasAccess = free || owned.has(c.id);
        let percent = 0;
        if (hasAccess && c._count.lessonLinks > 0) {
          const lessons = await prisma.courseLesson.findMany({
            where: { courseId: c.id },
            select: { lessonId: true },
          });
          const lessonIds = lessons.map((l) => l.lessonId);
          const [progresses, quizCounts, examStates] = await Promise.all([
            prisma.lessonProgress.findMany({
              where: { candidateId: student.id, lessonId: { in: lessonIds } },
            }),
            prisma.lessonQuizItem.groupBy({ by: ['lessonId'], where: { lessonId: { in: lessonIds } }, _count: true }),
            lessonExamStates(student.id, lessonIds),
          ]);
          const countOf = new Map(quizCounts.map((q) => [q.lessonId, q._count]));
          const percents = lessons.map((l) => {
            const p = progresses.find((x) => x.lessonId === l.lessonId);
            const examState = examStates.get(l.lessonId);
            if (examState) return examState.passed ? 100 : p?.contentRead ? 50 : 0;
            return lessonPercent(p as ProgressRow | undefined, countOf.get(l.lessonId) ?? 0);
          });
          percent = Math.round(percents.reduce((a, b) => a + b, 0) / percents.length);
        }
        return {
          id: c.id,
          code: c.code,
          category: c.category,
          title: pickLang(c.titles, lang, 'title') ?? c.code,
          summary: pickLang(c.titles, lang, 'summary') ?? '',
          priceRwf: c.priceRwf,
          hasAccess,
          lessonCount: c._count.lessonLinks,
          examCount: c.exams.length,
          percent,
        };
      }),
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/course/:slug', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lang = parseLang(req.query.lang);
    const course = await prisma.course.findFirst({
      where: { OR: [{ id: req.params.slug }, { code: req.params.slug }] },
      include: {
        titles: true,
        lessonLinks: {
          orderBy: { order: 'asc' },
          include: { lesson: { include: { titles: true, _count: { select: { blocks: true, quizItems: true } } } } },
        },
        exams: {
          where: { status: 'ACTIVE', lessonId: null },
          select: { id: true, title: true, numQuestions: true, timerMinutes: true, passPercent: true, priceRwf: true },
        },
      },
    });
    if (!course || course.status !== 'PUBLISHED') throw new AppError(404, 'Course not found');
    const hasAccess = await hasCourseAccess(student.id, course);

    const lessonIds = course.lessonLinks.map((l) => l.lesson.id);
    const progresses = hasAccess
      ? await prisma.lessonProgress.findMany({ where: { candidateId: student.id, lessonId: { in: lessonIds } } })
      : [];
    const examStates = hasAccess ? await lessonExamStates(student.id, lessonIds) : new Map();

    const passPercent = course.lessonPassPercent;
    let prevPassed = true;
    const lessons = course.lessonLinks
      .filter((l) => l.lesson.status === 'PUBLISHED')
      .map((l, i) => {
        const quizCount = l.lesson._count.quizItems;
        const p = progresses.find((x) => x.lessonId === l.lesson.id);
        const examState = examStates.get(l.lesson.id) ?? null;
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
          (p as ProgressRow | undefined) ?? {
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
          id: l.lesson.id,
          slug: l.lesson.slug,
          category: l.lesson.category,
          coverPath: l.lesson.coverPath,
          title: pickLang(l.lesson.titles, lang, 'title') ?? l.lesson.slug,
          summary: pickLang(l.lesson.titles, lang, 'summary') ?? '',
          blockCount: l.lesson._count.blocks,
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

    res.json({
      success: true,
      data: {
        id: course.id,
        code: course.code,
        category: course.category,
        priceRwf: course.priceRwf,
        hasAccess,
        settings: {
          sequentialUnlock: course.sequentialUnlock,
          lessonPassPercent: course.lessonPassPercent,
          lessonMaxTrials: course.lessonMaxTrials,
        },
        title: pickLang(course.titles, lang, 'title') ?? course.code,
        summary: pickLang(course.titles, lang, 'summary') ?? '',
        lessons,
        exams: course.exams,
        stats: {
          lessonCount: lessons.length,
          lessonsRead: lessons.filter((l) => l.progress.contentRead).length,
          exercisesDone: lessons.filter((l) => l.quizCount > 0 && l.progress.answeredCount === l.quizCount).length,
          percent: lessons.length ? Math.round(lessons.reduce((a, b) => a + b.progress.percent, 0) / lessons.length) : 0,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/course/lesson/:slug', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lang = parseLang(req.query.lang);
    const lessonRef = await loadLesson(student.id, req.params.slug);
    const gate = await lessonGate(student.id, lessonRef.id);
    if (gate.locked) {
      throw new AppError(403, gate.lockedReason ?? 'Lesson locked');
    }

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
      prisma.lessonQuizAnswer.findMany({ where: { candidateId: student.id, lessonId: lesson.id } }),
      prisma.lessonProgress.findUnique({ where: { candidateId_lessonId: { candidateId: student.id, lessonId: lesson.id } } }),
      lessonExamState(student.id, lesson.id),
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
        quiz: questions.map((q) => ({ ...q, selected: savedByQuestion.get(q.id)?.selectedLetter ?? null })),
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

studentRouter.post('/course/lesson/:slug/read', validateBody((v) => z.object({}).passthrough().parse(v)), async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lessonRef = await loadLesson(student.id, req.params.slug);
    const gate = await lessonGate(student.id, lessonRef.id);
    if (gate.locked) throw new AppError(403, gate.lockedReason ?? 'Lesson locked');

    await prisma.lessonProgress.upsert({
      where: { candidateId_lessonId: { candidateId: student.id, lessonId: lessonRef.id } },
      update: { contentRead: true },
      create: { candidateId: student.id, lessonId: lessonRef.id, contentRead: true },
    });
    const quizCount = await prisma.lessonQuizItem.count({ where: { lessonId: lessonRef.id } });
    const answered = await prisma.lessonQuizAnswer.count({
      where: { candidateId: student.id, lessonId: lessonRef.id, selectedLetter: { not: null } },
    });
    if (quizCount === 0 || answered === quizCount) {
      const row = await prisma.lessonProgress.findUnique({
        where: { candidateId_lessonId: { candidateId: student.id, lessonId: lessonRef.id } },
      });
      if (row && !row.completedAt) {
        await prisma.lessonProgress.update({ where: { id: row.id }, data: { completedAt: new Date() } });
      }
    }
    const fresh = await recomputeProgress(student.id, lessonRef.id);
    res.json({ success: true, progress: progressDto(fresh, quizCount) });
  } catch (err) {
    next(err);
  }
});

const answerSchema = z.object({
  questionId: z.string().min(1),
  letter: z.enum(['A', 'B', 'C', 'D']).nullable().optional(),
});

studentRouter.post('/course/lesson/:slug/answer', validateBody((v) => answerSchema.parse(v)), async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lessonRef = await loadLesson(student.id, req.params.slug);
    const gate = await lessonGate(student.id, lessonRef.id);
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
          candidateId: student.id,
          lessonId: lessonRef.id,
          questionId: req.body.questionId,
        },
      },
      update: { selectedLetter: letter, isCorrect, answeredAt: letter ? new Date() : null },
      create: {
        candidateId: student.id,
        lessonId: lessonRef.id,
        questionId: req.body.questionId,
        selectedLetter: letter,
        isCorrect,
        answeredAt: letter ? new Date() : null,
      },
    });

    const quizCount = await prisma.lessonQuizItem.count({ where: { lessonId: lessonRef.id } });
    const fresh = await recomputeProgress(student.id, lessonRef.id);
    res.json({ success: true, isCorrect, progress: progressDto(fresh, quizCount) });
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/course/lesson/:slug/reset', validateBody((v) => z.object({}).passthrough().parse(v)), async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lessonRef = await loadLesson(student.id, req.params.slug);
    const gate = await lessonGate(student.id, lessonRef.id);
    if (gate.locked) throw new AppError(403, gate.lockedReason ?? 'Lesson locked');
    if (gate.passed) throw new AppError(403, 'You already passed this lesson.');

    await prisma.lessonQuizAnswer.deleteMany({ where: { candidateId: student.id, lessonId: lessonRef.id } });
    await prisma.lessonProgress.upsert({
      where: { candidateId_lessonId: { candidateId: student.id, lessonId: lessonRef.id } },
      update: { answeredCount: 0, correctCount: 0, lastPercent: null },
      create: { candidateId: student.id, lessonId: lessonRef.id },
    });
    const quizCount = await prisma.lessonQuizItem.count({ where: { lessonId: lessonRef.id } });
    const fresh = await recomputeProgress(student.id, lessonRef.id);
    res.json({ success: true, progress: progressDto(fresh, quizCount) });
  } catch (err) {
    next(err);
  }
});

/** Slide deck of one block, converted on demand so it previews instead of downloading. */
studentRouter.get('/course/lesson/:slug/blocks/:blockId/slides', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lessonRef = await loadLesson(student.id, req.params.slug);
    res.json({ success: true, data: await ensureBlockSlides(lessonRef.id, req.params.blockId) });
  } catch (err) {
    next(err);
  }
});

/** Whole-lesson deck of one language (?lang=KI|EN|FR), converted on demand. */
studentRouter.get('/course/lesson/:slug/deck/slides', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lessonRef = await loadLesson(student.id, req.params.slug);
    res.json({ success: true, data: await ensureDeckSlides(lessonRef.id, parseLang(req.query.lang)) });
  } catch (err) {
    next(err);
  }
});

// ---------- lesson exams (portal) ----------

const lessonExamAnswerSchema = z.object({
  sessionId: z.string().min(1),
  questionId: z.string().min(1),
  letter: z.enum(['A', 'B', 'C', 'D']).nullable().optional(),
  timeRemaining: z.number().int().min(0).optional(),
});

const lessonExamSubmitSchema = z.object({ sessionId: z.string().min(1) });

studentRouter.post(
  '/course/lesson/:slug/exam/start',
  validateBody((v) => z.object({}).passthrough().parse(v)),
  async (req, res, next) => {
    try {
      const student = await studentOf(req);
      const lessonRef = await loadLesson(student.id, req.params.slug);
      const gate = await lessonGate(student.id, lessonRef.id);
      if (gate.locked) throw new AppError(403, gate.lockedReason ?? 'Lesson locked');

      const payload = await startLessonExam(student.id, lessonRef.id, null);
      res.json({ success: true, ...payload });
    } catch (err) {
      next(err);
    }
  },
);

studentRouter.post(
  '/course/lesson/:slug/exam/answer',
  validateBody((v) => lessonExamAnswerSchema.parse(v)),
  async (req, res, next) => {
    try {
      const student = await studentOf(req);
      await loadLesson(student.id, req.params.slug);

      const answer = await saveLessonExamAnswer(
        student.id,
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

studentRouter.post(
  '/course/lesson/:slug/exam/submit',
  validateBody((v) => lessonExamSubmitSchema.parse(v)),
  async (req, res, next) => {
    try {
      const student = await studentOf(req);
      await loadLesson(student.id, req.params.slug);

      const result = await submitLessonExam(student.id, req.body.sessionId);
      res.json({ success: true, result });
    } catch (err) {
      next(err);
    }
  },
);

/** Free practice: the exam's questions with answers, no session, no attempt. */
studentRouter.get('/course/lesson/:slug/exam/practice', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lessonRef = await loadLesson(student.id, req.params.slug);
    res.json({ success: true, data: await practiceLessonExam(lessonRef.id) });
  } catch (err) {
    next(err);
  }
});

/** Past attempts for this lesson's exam (one row per session with marks). */
studentRouter.get('/course/lesson/:slug/exam/history', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lessonRef = await loadLesson(student.id, req.params.slug);
    res.json({ success: true, data: await lessonExamHistory(student.id, lessonRef.id) });
  } catch (err) {
    next(err);
  }
});

// ---------- my results ----------

studentRouter.get('/results', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const [results, certificates] = await Promise.all([
      prisma.examResult.findMany({
        where: { session: { candidateId: student.id, exam: { lessonId: null } } },
        include: {
          session: { include: { exam: { select: { id: true, title: true, passPercent: true, numQuestions: true, courseId: true } } } },
        },
        orderBy: { awardedAt: 'desc' },
      }),
      prisma.certificate.findMany({
        where: { candidateId: student.id },
        include: { course: { select: { id: true, code: true } } },
        orderBy: { awardedAt: 'desc' },
      }),
    ]);

    res.json({
      success: true,
      data: {
        exams: results.map((r) => ({
          id: r.id,
          sessionId: r.sessionId,
          examId: r.session.exam.id,
          examTitle: r.session.exam.title,
          courseId: r.session.exam.courseId,
          passed: r.passed,
          scorePercent: r.scorePercent,
          correctCount: r.correctCount,
          totalQuestions: r.totalQuestions,
          awardedAt: r.awardedAt,
        })),
        certificates: certificates.map((c) => ({
          id: c.id,
          courseId: c.courseId,
          courseCode: c.course?.code ?? null,
          sessionId: c.sessionId,
          scorePercent: c.scorePercent,
          awardedAt: c.awardedAt,
          serial: c.serial,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ---------- shop & payments ----------

studentRouter.get('/shop', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lang = parseLang(req.query.lang);
    const [courses, exams, ownedRows] = await Promise.all([
      prisma.course.findMany({
        where: { status: 'PUBLISHED', priceRwf: { gt: 0 } },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        include: { titles: true, _count: { select: { lessonLinks: true } } },
      }),
      prisma.exam.findMany({
        where: { status: 'ACTIVE', lessonId: null, priceRwf: { gt: 0 } },
        orderBy: { createdAt: 'asc' },
        include: { course: { select: { titles: true } } },
      }),
      prisma.courseAccess.findMany({ where: { candidateId: student.id } }),
    ]);
    const owned = new Set(ownedRows.map((a) => a.courseId));

    res.json({
      success: true,
      data: {
        providers: availableProviders(),
        student: { purchasedTrials: student.purchasedTrials },
        courses: courses.map((c) => ({
          id: c.id,
          title: pickLang(c.titles, lang, 'title') ?? c.code,
          summary: pickLang(c.titles, lang, 'summary') ?? '',
          priceRwf: c.priceRwf,
          lessonCount: c._count.lessonLinks,
          owned: owned.has(c.id),
        })),
        exams: exams.map((e) => ({
          id: e.id,
          title: e.title,
          priceRwf: e.priceRwf,
          numQuestions: e.numQuestions,
          timerMinutes: e.timerMinutes,
          passPercent: e.passPercent,
          courseId: e.courseId,
          courseTitle: e.course ? (pickLang(e.course.titles, lang, 'title') ?? null) : null,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

const checkoutSchema = z.object({
  kind: z.enum(['COURSE', 'TRIALS']),
  courseId: z.string().optional(),
  examId: z.string().optional(),
  trials: z.number().int().min(1).max(10).optional(),
  provider: z.enum(['MOMO_MTN', 'MOMO_AIRTEL', 'MOCK', 'MANUAL']),
  phoneNumber: z.string().max(20).optional().nullable(),
  note: z.string().max(300).optional().nullable(),
});

studentRouter.post('/checkout', validateBody((v) => checkoutSchema.parse(v)), async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const body = req.body as z.infer<typeof checkoutSchema>;

    let amount = 0;
    let courseId: string | null = null;
    let examId: string | null = null;
    let trials = 0;

    if (body.kind === 'COURSE') {
      if (!body.courseId) throw new AppError(400, 'Pick a course to buy.');
      const course = await prisma.course.findUnique({ where: { id: body.courseId } });
      if (!course || course.status !== 'PUBLISHED') throw new AppError(404, 'Course not found');
      if (!course.priceRwf || course.priceRwf <= 0) throw new AppError(400, 'This course is free.');
      if (await hasCourseAccess(student.id, course)) throw new AppError(409, 'You already own this course.');
      amount = course.priceRwf;
      courseId = course.id;
    } else {
      if (!body.examId) throw new AppError(400, 'Pick an exam to buy trials for.');
      const exam = await prisma.exam.findUnique({ where: { id: body.examId } });
      if (!exam || exam.status !== 'ACTIVE' || exam.lessonId) throw new AppError(404, 'Exam not found or not active.');
      if (!exam.priceRwf || exam.priceRwf <= 0) throw new AppError(400, 'Trials for this exam are not for sale.');
      trials = body.trials ?? 1;
      amount = exam.priceRwf * trials;
      examId = exam.id;
      courseId = exam.courseId;
    }

    if ((body.provider === 'MOMO_MTN' || body.provider === 'MOMO_AIRTEL') && !body.phoneNumber) {
      throw new AppError(400, 'Enter the mobile money number to pay from.');
    }
    if (body.provider === 'MANUAL' && !body.note?.trim()) {
      throw new AppError(400, 'Enter the transaction reference you received when sending the money.');
    }

    const payment = await prisma.payment.create({
      data: {
        candidateId: student.id,
        kind: body.kind,
        courseId,
        examId,
        trials,
        amount,
        provider: body.provider,
        phoneNumber: body.phoneNumber?.trim() || null,
        note: body.note?.trim() || null,
      },
      select: paymentSelect,
    });

    try {
      const gateway = gatewayFor(body.provider);
      const result = await gateway.initiate({
        paymentId: payment.id,
        amount,
        currency: config.payment.currency,
        phoneNumber: body.phoneNumber,
        description: body.kind === 'COURSE' ? 'Course access' : `${trials} exam trial(s)`,
      });
      await prisma.payment.update({ where: { id: payment.id }, data: { providerRef: result.providerRef } });
      res.status(201).json({
        success: true,
        data: { ...paymentDto(payment as PaymentRow, parseLang(req.query.lang)), providerRef: result.providerRef },
        checkout: result.checkout,
      });
    } catch (e) {
      await markPaymentFailed(payment.id);
      throw e;
    }
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/payments', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lang = parseLang(req.query.lang);
    const payments = await prisma.payment.findMany({
      where: { candidateId: student.id },
      orderBy: { createdAt: 'desc' },
      select: paymentSelect,
    });
    res.json({ success: true, data: payments.map((p) => paymentDto(p as PaymentRow, lang)) });
  } catch (err) {
    next(err);
  }
});

/** Poll one payment; mobile-money rows are refreshed from the gateway first. */
studentRouter.get('/payments/:id', async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lang = parseLang(req.query.lang);
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, select: paymentSelect });
    if (!payment || payment.candidateId !== student.id) throw new AppError(404, 'Payment not found');

    if (payment.status === 'PENDING' && (payment.provider === 'MOMO_MTN' || payment.provider === 'MOMO_AIRTEL')) {
      const gateway = gatewayFor(payment.provider);
      const status = payment.providerRef && gateway.getStatus ? await gateway.getStatus(payment.providerRef) : 'PENDING';
      if (status === 'SUCCESS') await markPaymentPaid(payment.id);
      else if (status === 'FAILED') await markPaymentFailed(payment.id);
    }

    const fresh = await prisma.payment.findUnique({ where: { id: payment.id }, select: paymentSelect });
    res.json({
      success: true,
      data: paymentDto(fresh as PaymentRow, lang),
      student: studentDto(await studentOf(req)),
    });
  } catch (err) {
    next(err);
  }
});

const simulateSchema = z.object({ outcome: z.enum(['SUCCESS', 'FAILED']) });

/** Demo gateway only: flip a pending payment the way a callback would. */
studentRouter.post('/payments/:id/simulate', validateBody((v) => simulateSchema.parse(v)), async (req, res, next) => {
  try {
    const student = await studentOf(req);
    const lang = parseLang(req.query.lang);
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, select: paymentSelect });
    if (!payment || payment.candidateId !== student.id) throw new AppError(404, 'Payment not found');
    if (payment.provider !== 'MOCK') throw new AppError(400, 'Only demo payments can be simulated.');
    if (payment.status !== 'PENDING') throw new AppError(409, 'This payment is already processed.');

    if (req.body.outcome === 'SUCCESS') await markPaymentPaid(payment.id);
    else await markPaymentFailed(payment.id);
    const fresh = await prisma.payment.findUnique({ where: { id: payment.id }, select: paymentSelect });
    res.json({
      success: true,
      data: paymentDto(fresh as PaymentRow, lang),
      student: studentDto(await studentOf(req)),
    });
  } catch (err) {
    next(err);
  }
});

export default studentRouter;
