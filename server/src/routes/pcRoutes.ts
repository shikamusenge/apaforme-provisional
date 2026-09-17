import { Router } from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import type { IncomingHttpHeaders } from 'node:http';
import { prisma } from '../lib/prisma.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { validateBody } from '../middleware/validate.js';
import { answerLetterOf, sampleQuestions, shuffle } from '../utils/helpers.js';

const router = Router();

const pcLoginSchema = z.object({ code: z.string().min(1).max(64) });

/** List exams the candidate can start right now (admin must have activated them). */
router.get('/exams', async (req, res, next) => {
  try {
    parsePcToken(req);
    const exams = await prisma.exam.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, title: true, numQuestions: true, timerMinutes: true, passPercent: true },
      orderBy: { updatedAt: 'desc' },
    });
    res.json({ success: true, data: exams });
  } catch (err) {
    next(err);
  }
});

/**
 * The machine identifies itself with its PC code. Returns what the screen
 * should show: the assigned candidate (or nothing) plus whether the PC is
 * registered at all.
 */
router.post('/login', validateBody((v) => pcLoginSchema.parse(v)), async (req, res, next) => {
  try {
    const code = req.body.code.trim().toUpperCase();
    const pc = await prisma.pc.findUnique({
      where: { code },
      include: {
        candidate: { select: { id: true, firstName: true, lastName: true, middleName: true, photoPath: true, preferredLang: true } },
      },
    });

    if (!pc) throw new AppError(404, 'This PC is not registered. Contact the admin.');

    const token = jwt.sign({ pcCode: pc.code, role: 'pc' }, config.jwtSecret, { expiresIn: '24h' });

    await prisma.pc.update({ where: { id: pc.id }, data: { lastActiveAt: new Date() } });

    res.json({
      success: true,
      token,
      pc: { code: pc.code, name: pc.name },
      candidate: pc.candidate,
    });
  } catch (err) {
    next(err);
  }
});

const startSchema = z.object({
  examId: z.string().min(1),
  language: z.enum(['KI', 'EN', 'FR']).optional(),
});

router.post('/start', validateBody((v) => startSchema.parse(v)), async (req, res, next) => {
  try {
    const token = parsePcToken(req);
    const pc = await prisma.pc.findUnique({
      where: { code: token.pcCode },
      include: { candidate: { select: { id: true, preferredLang: true } } },
    });
    if (!pc) throw new AppError(401, 'PC not found');
    if (!pc.candidate) throw new AppError(400, 'No candidate is assigned to this PC yet.');

    const exam = await prisma.exam.findUnique({
      where: { id: req.body.examId },
      include: { questions: { select: { questionId: true, order: true } } },
    });
    if (!exam) throw new AppError(404, 'Exam not found');
    if (exam.status !== 'ACTIVE') throw new AppError(400, 'This exam is not active.');

    // Resume an in-progress attempt if one exists; otherwise a new attempt can
    // be started any time the candidate is still assigned to this PC (retakes
    // are allowed — every attempt is kept as its own session for history).
    const existing = await prisma.examSession.findFirst({
      where: { examId: exam.id, candidateId: pc.candidate.id },
      orderBy: { createdAt: 'desc' },
      include: { exam: true, result: true },
    });

    if (existing && existing.status === 'STARTED') {
      const payload = await buildExamResponse(existing.id);
      res.json({ success: true, resumed: true, ...payload });
      return;
    }

    // Build the question set for this run
    let questionIds: string[];
    if (exam.questions.length > 0) {
      questionIds = exam.questions
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((q) => q.questionId);
      if (exam.shuffleQuestions) questionIds = shuffle(questionIds);
      if (questionIds.length > exam.numQuestions) questionIds = questionIds.slice(0, exam.numQuestions);
    } else {
      const all = await prisma.question.findMany({
        where: { correctLetter: { not: null } },
        select: { id: true },
      });
      questionIds = sampleQuestions(
        all.map((q) => q.id),
        Math.min(exam.numQuestions, all.length),
      );
      if (exam.shuffleQuestions) questionIds = shuffle(questionIds);
    }

    let sessionId: string;
    if (existing && existing.status === 'ASSIGNED') {
      sessionId = existing.id;
    } else {
      const created = await prisma.examSession.create({
        data: {
          examId: exam.id,
          candidateId: pc.candidate.id,
          pcId: pc.id,
          status: 'STARTED',
          startedAt: new Date(),
          timeRemaining: exam.timerMinutes * 60,
        },
      });
      sessionId = created.id;
    }

    // Snapshot the questions into answers rows
    for (let i = 0; i < questionIds.length; i++) {
      await prisma.examAnswer.upsert({
        where: { sessionId_questionId: { sessionId, questionId: questionIds[i] } },
        update: {},
        create: { sessionId, questionId: questionIds[i] },
      });
    }

    await prisma.examSession.update({
      where: { id: sessionId },
      data: { status: 'STARTED', startedAt: new Date(), timeRemaining: exam.timerMinutes * 60 },
    });
    await prisma.pc.update({ where: { id: pc.id }, data: { status: 'BUSY', lastActiveAt: new Date() } });

    const payload = await buildExamResponse(sessionId);
    res.json({ success: true, resumed: false, ...payload });
  } catch (err) {
    next(err);
  }
});

const answerSchema = z.object({
  sessionId: z.string().min(1),
  questionId: z.string().min(1),
  letter: z.string().optional().nullable(),
  timeRemaining: z.number().int().min(0).optional(),
});

router.post('/answer', validateBody((v) => answerSchema.parse(v)), async (req, res, next) => {
  try {
    const token = parsePcToken(req);
    const session = await prisma.examSession.findUnique({
      where: { id: req.body.sessionId },
      include: { pc: true },
    });
    if (!session) throw new AppError(404, 'Session not found');
    if (session.pc?.code !== token.pcCode) throw new AppError(403, 'Not your session');
    if (session.status !== 'STARTED') throw new AppError(400, 'Session not in progress');

    const letter = req.body.letter ? answerLetterOf(req.body.letter) : null;

    const question = await prisma.question.findUnique({ where: { id: req.body.questionId } });
    if (!question) throw new AppError(404, 'Question not found');

    const isCorrect = letter ? (question.correctLetter ? letter === question.correctLetter : null) : null;

    const answer = await prisma.examAnswer.upsert({
      where: { sessionId_questionId: { sessionId: session.id, questionId: req.body.questionId } },
      update: {
        selectedLetter: letter,
        isCorrect,
        answeredAt: letter ? new Date() : null,
      },
      create: {
        sessionId: session.id,
        questionId: req.body.questionId,
        selectedLetter: letter,
        isCorrect,
        answeredAt: letter ? new Date() : null,
      },
    });

    // store remaining time for resume support
    if (typeof req.body.timeRemaining === 'number') {
      await prisma.examSession.update({
        where: { id: session.id },
        data: { timeRemaining: req.body.timeRemaining, lastActiveAt: new Date() },
      });
    }

    res.json({ success: true, answer });
  } catch (err) {
    next(err);
  }
});

// ---------- helpers ----------

const submitSchema = z.object({
  sessionId: z.string().min(1),
});

router.post('/submit', validateBody((v) => submitSchema.parse(v)), async (req, res, next) => {
  try {
    const token = parsePcToken(req);
    const session = await prisma.examSession.findUnique({
      where: { id: req.body.sessionId },
      include: { pc: true, exam: true },
    });
    if (!session) throw new AppError(404, 'Session not found');
    if (session.pc?.code !== token.pcCode) throw new AppError(403, 'Not your session');
    if (session.status !== 'STARTED') throw new AppError(400, 'Session not in progress');

    const result = await gradeSession(session.id);
    await prisma.examSession.update({
      where: { id: session.id },
      data: { status: 'FINISHED', endedAt: new Date(), timeRemaining: 0 },
    });
    await prisma.pc.update({ where: { id: session.pcId! }, data: { status: 'FREE' } });

    res.json({ success: true, result });
  } catch (err) {
    next(err);
  }
});

const sessionGetSchema = z.object({ sessionId: z.string().min(1) });

router.post('/session', validateBody((v) => sessionGetSchema.parse(v)), async (req, res, next) => {
  try {
    const token = parsePcToken(req);
    const session = await prisma.examSession.findUnique({
      where: { id: req.body.sessionId },
      include: { pc: true },
    });
    if (!session) throw new AppError(404, 'Session not found');
    if (session.pc?.code !== token.pcCode) throw new AppError(403, 'Not your session');

    const payload = await buildExamResponse(session.id);
    res.json({ success: true, ...payload });
  } catch (err) {
    next(err);
  }
});

// ---------- helpers ----------

function parsePcToken(req: { headers: IncomingHttpHeaders }): { pcCode: string } {
  const header = req.headers.authorization;
  const token = (Array.isArray(header) ? header[0] : header)?.replace(/^Bearer\s+/i, '');
  if (!token) throw new AppError(401, 'Not authenticated');
  const payload = jwt.verify(token, config.jwtSecret) as { pcCode: string; role: string };
  if (payload.role !== 'pc') throw new AppError(401, 'Not a PC token');
  return payload;
}

async function buildExamResponse(sessionId: string) {
  const session = await prisma.examSession.findUnique({
    where: { id: sessionId },
    include: {
      exam: true,
      candidate: { select: { id: true, firstName: true, lastName: true, middleName: true, photoPath: true } },
      answers: { include: { question: { select: { id: true, number: true, imagePath: true, correctLetter: true } } } },
    },
  });
  if (!session) throw new AppError(404, 'Session not found');

  const questionIds = session.answers.map((a) => a.questionId);
  const contents = await prisma.questionContent.findMany({
    where: { questionId: { in: questionIds } },
  });

  const contentMap = new Map<string, Record<string, QuestionContentMap>>();
  for (const c of contents) {
    const id = c.questionId;
    const byLang: Record<string, QuestionContentMap> = contentMap.get(id) ?? {};
    byLang[c.lang] = { text: c.text, optionA: c.optionA, optionB: c.optionB, optionC: c.optionC, optionD: c.optionD };
    contentMap.set(id, byLang);
  }

  const langText = (id: string, field: 'text' | 'optionA' | 'optionB' | 'optionC' | 'optionD') => {
    const byLang = contentMap.get(id);
    return {
      en: byLang?.EN?.[field] ?? byLang?.FR?.[field] ?? byLang?.KI?.[field] ?? '',
      fr: byLang?.FR?.[field] ?? byLang?.EN?.[field] ?? byLang?.KI?.[field] ?? '',
      ki: byLang?.KI?.[field] ?? byLang?.EN?.[field] ?? byLang?.FR?.[field] ?? '',
    };
  };

  const questions = session.answers.map((a) => ({
    id: a.questionId,
    number: a.question.number,
    imagePath: a.question.imagePath,
    text: langText(a.questionId, 'text'),
    options: {
      A: langText(a.questionId, 'optionA'),
      B: langText(a.questionId, 'optionB'),
      C: langText(a.questionId, 'optionC'),
      D: langText(a.questionId, 'optionD'),
    },
    selected: a.selectedLetter,
  }));

  const answeredCount = session.answers.filter((a) => a.selectedLetter).length;

  return {
    session: {
      id: session.id,
      status: session.status,
      startedAt: session.startedAt,
      timeRemaining: session.timeRemaining,
      currentQuestion: session.currentQuestion,
      answeredCount,
      totalQuestions: questions.length,
    },
    exam: {
      id: session.exam.id,
      title: session.exam.title,
      timerMinutes: session.exam.timerMinutes,
      passPercent: session.exam.passPercent,
      shuffleOptions: session.exam.shuffleOptions,
    },
    candidate: session.candidate,
    questions,
  };
}

interface QuestionContentMap {
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
}

export async function gradeSession(sessionId: string) {
  const session = await prisma.examSession.findUnique({
    where: { id: sessionId },
    include: {
      exam: true,
      answers: true,
    },
  });
  if (!session) throw new AppError(404, 'Session not found');

  const questionIds = session.answers.map((a) => a.questionId);
  const questions = await prisma.question.findMany({
    where: { id: { in: questionIds } },
    select: { id: true, correctLetter: true },
  });
  const correctMap = new Map(questions.map((q) => [q.id, q.correctLetter]));

  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  for (const a of session.answers) {
    const correct = correctMap.get(a.questionId);
    if (!a.selectedLetter) unansweredCount++;
    else if (a.selectedLetter === correct) correctCount++;
    else wrongCount++;
  }

  const total = session.answers.length;
  const scorePercent = total === 0 ? 0 : (correctCount / total) * 100;
  const passed = scorePercent >= session.exam.passPercent;

  const result = await prisma.examResult.upsert({
    where: { sessionId },
    update: {
      totalQuestions: total,
      correctCount,
      wrongCount,
      unansweredCount,
      scorePercent: Math.round(scorePercent * 100) / 100,
      passed,
    },
    create: {
      sessionId,
      totalQuestions: total,
      correctCount,
      wrongCount,
      unansweredCount,
      scorePercent: Math.round(scorePercent * 100) / 100,
      passed,
    },
  });

  // persist per-answer correctness now that we have the key
  for (const a of session.answers) {
    await prisma.examAnswer.update({
      where: { id: a.id },
      data: { isCorrect: a.selectedLetter ? a.selectedLetter === correctMap.get(a.questionId) : null },
    });
  }

  return result;
}

export default router;