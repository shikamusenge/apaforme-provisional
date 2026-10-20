import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { assertOptionsRenderable, IMAGE_COLUMNS, removeManagedImage } from '../lib/questionImages.js';

const router = Router();
router.use(requireAdmin);

const examSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  timerMinutes: z.number().int().min(1).max(600),
  passPercent: z.number().min(1).max(100),
  numQuestions: z.number().int().min(1).max(1000),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']).optional(),
  courseId: z.string().optional().nullable(),
  priceRwf: z.number().int().min(0).max(100_000_000).optional().nullable(),
  isFinal: z.boolean().optional(),
});

router.get('/', async (_req, res, next) => {
  try {
    const [exams, finished] = await Promise.all([
      prisma.exam.findMany({
        where: { lessonId: null }, // lesson exams are edited from the lesson editor
        orderBy: { createdAt: 'desc' },
        include: {
          course: { select: { id: true, code: true, titles: true } },
          _count: { select: { sessions: true, questions: true, customQuestions: true } },
        },
      }),
      prisma.examSession.groupBy({
        by: ['examId'],
        where: { status: 'FINISHED' },
        _count: { _all: true },
      }),
    ]);
    const finishedMap = new Map(finished.map((f) => [f.examId, f._count._all]));

    const data = exams.map((ex) => ({
      ...ex,
      courseTitle: ex.course
        ? ex.course.titles.find((x) => x.lang === 'EN')?.title ?? ex.course.titles[0]?.title ?? ex.course.code
        : null,
      _count: { ...ex._count, finishedSessions: finishedMap.get(ex.id) ?? 0 },
    }));
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const exam = await prisma.exam.findUnique({
      where: { id: req.params.id },
      include: {
        course: { select: { id: true, code: true, titles: true } },
        questions: {
          orderBy: { order: 'asc' },
          include: { question: { include: { contents: true } } },
        },
        _count: { select: { customQuestions: true, sessions: true } },
      },
    });
    if (!exam) throw new AppError(404, 'Exam not found');
    res.json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

/** An exam may only be attached to a course that exists. */
async function assertCourseExists(courseId?: string | null): Promise<void> {
  if (!courseId) return;
  const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
  if (!course) throw new AppError(400, 'Course not found');
}

router.post('/', validateBody((v) => examSchema.parse(v)), async (req, res, next) => {
  try {
    await assertCourseExists(req.body.courseId);
    const exam = await prisma.exam.create({ data: req.body });
    res.status(201).json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody((v) => examSchema.partial().parse(v)), async (req, res, next) => {
  try {
    await assertCourseExists(req.body.courseId);
    const exam = await prisma.exam.update({ where: { id: req.params.id }, data: req.body });
    res.json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      const sessions = await tx.examSession.findMany({
        where: { examId: req.params.id },
        select: { id: true },
      });
      const sessionIds = sessions.map((s) => s.id);
      await tx.examAnswer.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await tx.examResult.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await tx.examSession.deleteMany({ where: { id: { in: sessionIds } } });
      // Custom questions cascade with the exam; bank questions are only unlinked.
      await tx.examQuestion.deleteMany({ where: { examId: req.params.id } });
      await tx.exam.update({ where: { id: req.params.id }, data: { assignedTo: { set: [] } } });
      await tx.exam.delete({ where: { id: req.params.id } });
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/activate', async (req, res, next) => {
  try {
    const exam = await prisma.exam.update({
      where: { id: req.params.id },
      data: { status: 'ACTIVE' },
    });
    res.json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/close', async (req, res, next) => {
  try {
    const exam = await prisma.exam.update({
      where: { id: req.params.id },
      data: { status: 'CLOSED' },
    });
    res.json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

const setQuestionsSchema = z.object({
  questionIds: z.array(z.string().min(1)).max(1000),
});

router.put('/:id/questions', validateBody((v) => setQuestionsSchema.parse(v)), async (req, res, next) => {
  try {
    const exam = await prisma.$transaction(async (tx) => {
      await tx.examQuestion.deleteMany({ where: { examId: req.params.id } });
      await tx.examQuestion.createMany({
        data: req.body.questionIds.map((qid: string, idx: number) => ({
          examId: req.params.id,
          questionId: qid,
          order: idx + 1,
        })),
      });
      return tx.exam.findUnique({
        where: { id: req.params.id },
        include: { questions: { orderBy: { order: 'asc' } } },
      });
    });
    res.json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

// ---------- Question set: bank picks + exam-owned custom questions ----------

/** Every question this exam will serve: the linked set plus its custom ones. */
router.get('/:id/questions', async (req, res, next) => {
  try {
    const exam = await prisma.exam.findUnique({
      where: { id: req.params.id },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { question: { include: { contents: true } } },
        },
        customQuestions: { include: { contents: true }, orderBy: { number: 'asc' } },
      },
    });
    if (!exam) throw new AppError(404, 'Exam not found');

    const custom = new Set(exam.customQuestions.map((q) => q.id));
    res.json({
      success: true,
      data: {
        selected: exam.questions.map((link) => ({
          ...link.question,
          isCustom: link.question.customExamId === exam.id,
        })),
        custom: exam.customQuestions,
        customCount: custom.size,
      },
    });
  } catch (err) {
    next(err);
  }
});

const customQuestionSchema = z.object({
  pattern: z.string().max(100).optional().nullable(),
  category: z.string().max(100).optional().nullable(),
  imagePath: z.string().max(500).optional().nullable(),
  optionImageA: z.string().max(500).optional().nullable(),
  optionImageB: z.string().max(500).optional().nullable(),
  optionImageC: z.string().max(500).optional().nullable(),
  optionImageD: z.string().max(500).optional().nullable(),
  correctLetter: z.enum(['A', 'B', 'C', 'D']),
  contents: z
    .array(
      z.object({
        lang: z.enum(['KI', 'EN', 'FR']),
        text: z.string().min(1),
        optionA: z.string(),
        optionB: z.string(),
        optionC: z.string(),
        optionD: z.string(),
      }),
    )
    .min(1)
    .max(3),
});

/**
 * Create a question owned by this exam. It is numbered after the highest
 * existing question (the column is unique across the whole bank) and linked
 * into the exam immediately so it is ready to be answered.
 */
router.post('/:id/questions', validateBody((v) => customQuestionSchema.parse(v)), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof customQuestionSchema>;
    const exam = await prisma.exam.findUnique({
      where: { id: req.params.id },
      select: { id: true, _count: { select: { questions: true } } },
    });
    if (!exam) throw new AppError(404, 'Exam not found');
    assertOptionsRenderable(body.contents, body);

    const { contents, ...rest } = body;
    const question = await prisma.$transaction(async (tx) => {
      const highest = await tx.question.aggregate({ _max: { number: true } });
      const number = (highest._max.number ?? 0) + 1;
      const created = await tx.question.create({
        data: {
          ...rest,
          number,
          isCustom: true,
          customExamId: exam.id,
          contents: { create: contents },
        },
        include: { contents: true },
      });
      await tx.examQuestion.create({
        data: { examId: exam.id, questionId: created.id, order: exam._count.questions + 1 },
      });
      return created;
    });
    res.status(201).json({ success: true, data: question });
  } catch (err) {
    next(err);
  }
});

/**
 * Remove a question from this exam. A custom question is deleted outright (it
 * belongs to this exam only); a bank question is merely unlinked so it stays
 * reusable in other exams.
 */
router.delete('/:id/questions/:questionId', async (req, res, next) => {
  try {
    const exam = await prisma.exam.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!exam) throw new AppError(404, 'Exam not found');
    const question = await prisma.question.findUnique({
      where: { id: req.params.questionId },
      select: { id: true, customExamId: true, imagePath: true, optionImageA: true, optionImageB: true, optionImageC: true, optionImageD: true },
    });
    if (!question) throw new AppError(404, 'Question not found');

    const isCustom = question.customExamId === exam.id;
    await prisma.$transaction(async (tx) => {
      await tx.examQuestion.deleteMany({ where: { examId: exam.id, questionId: question.id } });
      if (isCustom) {
        // ExamAnswer.questionId is a RESTRICT FK, so drop the snapshots first,
        // then the question itself (its contents cascade).
        await tx.examAnswer.deleteMany({ where: { questionId: question.id } });
        await tx.question.delete({ where: { id: question.id } });
      }
      // Close the gap so the exam's ordering stays contiguous from 1.
      const remaining = await tx.examQuestion.findMany({ where: { examId: exam.id }, orderBy: { order: 'asc' } });
      for (const [idx, link] of remaining.entries()) {
        if (link.order === idx + 1) continue;
        await tx.examQuestion.update({
          where: { examId_questionId: { examId: exam.id, questionId: link.questionId } },
          data: { order: idx + 1 },
        });
      }
    });

    if (isCustom) IMAGE_COLUMNS.forEach((col) => removeManagedImage(question[col]));
    res.json({ success: true, deleted: isCustom });
  } catch (err) {
    next(err);
  }
});

// Results of this exam, joined with candidate + session
router.get('/:id/results', async (req, res, next) => {
  try {
    const results = await prisma.examResult.findMany({
      where: { session: { examId: req.params.id } },
      include: {
        session: { include: { candidate: true, pc: true } },
      },
      orderBy: { awardedAt: 'asc' },
    });
    const attempts = new Map<string, number>();
    const data = results.map((r) => {
      const attemptNo = (attempts.get(r.session.candidateId) ?? 0) + 1;
      attempts.set(r.session.candidateId, attemptNo);
      return {
        id: r.id,
        sessionId: r.session.id,
        attemptNo,
        passed: r.passed,
        scorePercent: r.scorePercent,
        correctCount: r.correctCount,
        wrongCount: r.wrongCount,
        unansweredCount: r.unansweredCount,
        totalQuestions: r.totalQuestions,
        awardedAt: r.awardedAt,
        candidate: {
          id: r.session.candidate.id,
          name: `${r.session.candidate.firstName} ${r.session.candidate.lastName}`,
          nationalId: r.session.candidate.nationalId,
          photoPath: r.session.candidate.photoPath,
          preferredLang: r.session.candidate.preferredLang,
        },
        pcCode: r.session.pc?.code ?? null,
        durationSecs: r.session.startedAt
          ? Math.max(0, Math.round((r.session.endedAt!.getTime() - r.session.startedAt.getTime()) / 1000))
          : null,
      };
    }).reverse();

    const passedCount = results.filter((r) => r.passed).length;
    const sum = results.reduce((a, b) => a + b.scorePercent, 0);
    const uniqueCandidates = new Set(results.map((r) => r.session.candidateId)).size;
    res.json({
      success: true,
      data,
      summary: {
        attempts: results.length,
        candidates: uniqueCandidates,
        passed: passedCount,
        passRate: results.length ? Math.round((passedCount / results.length) * 100) : 0,
        avgScore: results.length ? Math.round(sum / results.length) : 0,
        bestScore: results.length ? Math.max(...results.map((r) => r.scorePercent)) : 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Full per-attempt review: every answer with the question, options and key,
// language-agnostic so the admin UI can render it in any of the 3 languages.
router.get('/session/:sessionId', async (req, res, next) => {
  try {
    const session = await prisma.examSession.findUnique({
      where: { id: req.params.sessionId },
      include: {
        exam: { select: { id: true, title: true, passPercent: true, timerMinutes: true } },
        candidate: true,
        pc: { select: { id: true, code: true } },
        result: true,
        answers: {
          include: { question: { select: { id: true, number: true, imagePath: true, correctLetter: true, optionImageA: true, optionImageB: true, optionImageC: true, optionImageD: true } } },
          orderBy: { answeredAt: { sort: 'asc', nulls: 'last' } },
        },
      },
    });
    if (!session) throw new AppError(404, 'Session not found');

    const questionIds = session.answers.map((a) => a.questionId);
    const contents = await prisma.questionContent.findMany({
      where: { questionId: { in: questionIds } },
    });
    const contentMap = new Map<string, Record<string, { text: string; optionA: string; optionB: string; optionC: string; optionD: string }>>();
    for (const c of contents) {
      const byLang = contentMap.get(c.questionId) ?? {};
      byLang[c.lang] = { text: c.text, optionA: c.optionA, optionB: c.optionB, optionC: c.optionC, optionD: c.optionD };
      contentMap.set(c.questionId, byLang);
    }

    const pick = (id: string, field: 'text' | 'optionA' | 'optionB' | 'optionC' | 'optionD') => {
      const byLang = contentMap.get(id);
      return {
        en: byLang?.EN?.[field] ?? byLang?.FR?.[field] ?? byLang?.KI?.[field] ?? '',
        fr: byLang?.FR?.[field] ?? byLang?.EN?.[field] ?? byLang?.KI?.[field] ?? '',
        ki: byLang?.KI?.[field] ?? byLang?.EN?.[field] ?? byLang?.FR?.[field] ?? '',
      };
    };

    res.json({
      success: true,
      data: {
        session: {
          id: session.id,
          status: session.status,
          startedAt: session.startedAt,
          endedAt: session.endedAt,
          timeRemaining: session.timeRemaining,
          durationMinutes: session.durationMinutes ?? session.exam.timerMinutes,
          createdAt: session.createdAt,
        },
        exam: session.exam,
        candidate: {
          id: session.candidate.id,
          firstName: session.candidate.firstName,
          lastName: session.candidate.lastName,
          middleName: session.candidate.middleName,
          nationalId: session.candidate.nationalId,
          photoPath: session.candidate.photoPath,
          preferredLang: session.candidate.preferredLang,
        },
        pc: session.pc,
        result: session.result,
        answers: session.answers.map((a) => ({
          number: a.question.number,
          imagePath: a.question.imagePath,
          text: pick(a.questionId, 'text'),
          options: {
            A: pick(a.questionId, 'optionA'),
            B: pick(a.questionId, 'optionB'),
            C: pick(a.questionId, 'optionC'),
            D: pick(a.questionId, 'optionD'),
          },
          optionImages: {
            A: a.question.optionImageA,
            B: a.question.optionImageB,
            C: a.question.optionImageC,
            D: a.question.optionImageD,
          },
          correctLetter: a.question.correctLetter,
          selectedLetter: a.selectedLetter,
          isCorrect: a.isCorrect,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;