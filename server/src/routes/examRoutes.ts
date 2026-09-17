import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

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
});

router.get('/', async (_req, res, next) => {
  try {
    const [exams, finished] = await Promise.all([
      prisma.exam.findMany({
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { sessions: true, questions: true } } },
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
      include: { questions: { include: { question: { include: { contents: true } } } } },
    });
    if (!exam) throw new AppError(404, 'Exam not found');
    res.json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody((v) => examSchema.parse(v)), async (req, res, next) => {
  try {
    const exam = await prisma.exam.create({ data: req.body });
    res.status(201).json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody((v) => examSchema.partial().parse(v)), async (req, res, next) => {
  try {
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
      await tx.examQuestion.deleteMany({ where: { examId: req.params.id } });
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

// Results of this exam, joined with candidate + session
router.get('/:id/results', async (req, res, next) => {
  try {
    const results = await prisma.examResult.findMany({
      where: { session: { examId: req.params.id } },
      include: {
        session: { include: { candidate: true, pc: true } },
      },
      orderBy: { awardedAt: 'desc' },
    });
    res.json({
      success: true,
      data: results.map((r) => ({
        id: r.id,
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
        },
        pcCode: r.session.pc?.code ?? null,
        durationSecs: r.session.startedAt
          ? Math.max(0, Math.round((r.session.endedAt!.getTime() - r.session.startedAt.getTime()) / 1000))
          : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;