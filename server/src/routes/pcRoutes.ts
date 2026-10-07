import { Router } from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { parsePcToken } from '../lib/pcAuth.js';
import { validateBody } from '../middleware/validate.js';
import { answerLetterOf, sampleQuestions, shuffle } from '../utils/helpers.js';

const router = Router();

const pcLoginSchema = z.object({ code: z.string().min(1).max(64) });

/**
 * List the exams the candidate can start right now. An exam assigned by the
 * admin locks the station: that exam is the only one listed, even if other
 * exams are ACTIVE. With no assignment the station keeps the free choice.
 */
router.get('/exams', async (req, res, next) => {
  try {
    const token = parsePcToken(req);
    const pc = await prisma.pc.findUnique({
      where: { code: token.pcCode },
      select: { candidate: { select: { assignedExamId: true, courseId: true } } },
    });
    if (!pc) throw new AppError(401, 'PC not found');

    const select = { id: true, title: true, numQuestions: true, timerMinutes: true, passPercent: true } as const;
    const orderBy = { updatedAt: 'desc' } as const;

    if (pc.candidate?.assignedExamId) {
      const [assigned] = await prisma.exam.findMany({
        where: { id: pc.candidate.assignedExamId, status: 'ACTIVE' },
        select,
        take: 1,
      });
      res.json({ success: true, data: assigned ? [assigned] : [], locked: true });
      return;
    }

    // A course on its own still locks the station: the candidate may only sit
    // an exam that belongs to it.
    if (pc.candidate?.courseId) {
      const courseExams = await prisma.exam.findMany({
        where: { courseId: pc.candidate.courseId, status: 'ACTIVE' },
        select,
        orderBy,
      });
      res.json({ success: true, data: courseExams, locked: true });
      return;
    }

    const exams = await prisma.exam.findMany({ where: { status: 'ACTIVE' }, select, orderBy });
    res.json({ success: true, data: exams, locked: false });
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
        candidate: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            middleName: true,
            photoPath: true,
            preferredLang: true,
            maxTrials: true,
            durationMinutes: true,
            courseId: true,
            assignedExamId: true,
          },
        },
      },
    });

    if (!pc) throw new AppError(404, 'This PC is not registered. Contact the admin.');

    const token = jwt.sign({ pcCode: pc.code, role: 'pc' }, config.jwtSecret, { expiresIn: '24h' });

    await prisma.pc.update({ where: { id: pc.id }, data: { lastActiveAt: new Date() } });

    // What the station screen shows above the exam list: the enrolled course
    // and, when the admin locked one in, the single exam this PC may sit.
    const assignment = pc.candidate
      ? await prisma.candidate.findUnique({
          where: { id: pc.candidate.id },
          select: {
            course: { select: { id: true, code: true, titles: true } },
            assignedExam: {
              select: { id: true, title: true, numQuestions: true, timerMinutes: true, passPercent: true },
            },
          },
        })
      : null;

    res.json({
      success: true,
      token,
      pc: { code: pc.code, name: pc.name },
      candidate: pc.candidate,
      course: assignment?.course
        ? {
            id: assignment.course.id,
            code: assignment.course.code,
            title:
              assignment.course.titles.find((x) => x.lang === 'EN')?.title ??
              assignment.course.titles[0]?.title ??
              assignment.course.code,
          }
        : null,
      assignedExam: assignment?.assignedExam ?? null,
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
      include: {
        candidate: {
          select: {
            id: true,
            preferredLang: true,
            maxTrials: true,
            purchasedTrials: true,
            durationMinutes: true,
            assignedAt: true,
            assignedExamId: true,
            courseId: true,
          },
        },
      },
    });
    if (!pc) throw new AppError(401, 'PC not found');
    if (!pc.candidate) throw new AppError(400, 'No candidate is assigned to this PC yet.');

    // The station is locked to the exam the admin assigned to this candidate.
    if (pc.candidate.assignedExamId && pc.candidate.assignedExamId !== req.body.examId) {
      throw new AppError(403, 'This candidate is assigned to a different exam.');
    }

    const exam = await prisma.exam.findUnique({
      where: { id: req.body.examId },
      include: { questions: { select: { questionId: true, order: true } } },
    });
    if (!exam) throw new AppError(404, 'Exam not found');
    if (exam.status !== 'ACTIVE') throw new AppError(400, 'This exam is not active.');

    // A course-only assignment still narrows the station to that course's exams.
    // (An assigned exam wins: the admin was explicit about which one to sit.)
    if (!pc.candidate.assignedExamId && pc.candidate.courseId && exam.courseId !== pc.candidate.courseId) {
      throw new AppError(403, 'This exam does not belong to the assigned course.');
    }

    // Resume an in-progress attempt if one exists; otherwise a new attempt can
    // be started any time the candidate is still assigned to this PC (retakes
    // are allowed — every attempt is kept as its own session for history).
    const existing = await prisma.examSession.findFirst({
      where: { examId: exam.id, candidateId: pc.candidate.id },
      orderBy: { createdAt: 'desc' },
      include: { exam: true, result: true },
    });

    if (existing && existing.status === 'STARTED') {
      const expired = await finishIfExpired(existing.id);
      if (!expired) {
        const payload = await buildExamResponse(existing.id);
        res.json({ success: true, resumed: true, ...payload });
        return;
      }
      // else: the previous attempt timed out and was auto-submitted —
      // fall through and give the candidate a fresh attempt.
    }

    // Attempt limit: the admin-funded budget belongs to the current assignment,
    // so re-assigning the candidate starts the count over. Only sessions created
    // since the last assign-pc count toward the cap.
    const attemptsMade = await prisma.examSession.count({
      where: {
        examId: exam.id,
        candidateId: pc.candidate.id,
        status: { in: ['STARTED', 'FINISHED', 'ABANDONED'] },
        createdAt: pc.candidate.assignedAt ? { gte: pc.candidate.assignedAt } : undefined,
      },
    });
    const adminBudgetExhausted = Boolean(pc.candidate.maxTrials) && attemptsMade >= (pc.candidate.maxTrials ?? 0);

    // Once the assignment's budget is used up, the candidate can keep going on
    // trials bought in the portal. Those attempts ignore the assignment's
    // duration window (it bounds the admin-funded ones only) and are spent one
    // per new session, below, at the moment the attempt actually starts.
    let spendPurchased = false;
    if (adminBudgetExhausted) {
      if ((pc.candidate.purchasedTrials ?? 0) <= 0) {
        throw new AppError(
          403,
          `This candidate has used all ${pc.candidate.maxTrials} attempt(s) of the assignment and has no purchased trials left. Buy a trial pack in the student portal or ask the administrator to assign again.`,
        );
      }
      spendPurchased = true;
    }

    // Lifetime window: "Attempts allowed" and "Duration (min)" each bound how
    // long this assignment lives, independently. The attempt budget above is the
    // count bound; when a duration was set it is also a hard wall measured from
    // the moment of assignment, so the candidate cannot start another attempt
    // once the window has passed. Leaving it empty means no time bound.
    if (!spendPurchased && pc.candidate.durationMinutes && pc.candidate.assignedAt) {
      const expiresAt = pc.candidate.assignedAt.getTime() + pc.candidate.durationMinutes * 60 * 1000;
      if (Date.now() >= expiresAt) {
        throw new AppError(
          403,
          `This assignment expired on ${new Date(expiresAt).toLocaleString()}. Ask the administrator to assign you again.`,
        );
      }
    }

    // The assignment may override the exam's own duration for this candidate.
    const effectiveMinutes = pc.candidate.durationMinutes ?? exam.timerMinutes;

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
      // No explicit question set: sample the shared bank. Questions owned by
      // another exam are excluded — they are only ever served to that exam.
      const all = await prisma.question.findMany({
        where: { correctLetter: { not: null }, customExamId: null },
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
      if (spendPurchased) {
        // Atomic guard: two stations firing at once can never double-spend.
        const spent = await prisma.candidate.updateMany({
          where: { id: pc.candidate.id, purchasedTrials: { gt: 0 } },
          data: { purchasedTrials: { decrement: 1 } },
        });
        if (spent.count === 0) throw new AppError(403, 'No purchased trials left. Buy a trial pack in the student portal.');
      }
      const created = await prisma.examSession.create({
        data: {
          examId: exam.id,
          candidateId: pc.candidate.id,
          pcId: pc.id,
          status: 'STARTED',
          startedAt: new Date(),
          durationMinutes: effectiveMinutes,
          timeRemaining: effectiveMinutes * 60,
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
      data: { status: 'STARTED', startedAt: new Date(), durationMinutes: effectiveMinutes, timeRemaining: effectiveMinutes * 60 },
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

    // The exam clock is authoritative server-side: if the deadline has passed,
    // grade and finish the attempt right here.
    const auto = await finishIfExpired(session.id);
    if (auto) throw new AppError(400, 'Time is up — the exam was submitted automatically.');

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

    // Already finished (e.g. the deadline handler got there first): return the
    // graded result idempotently so the station's auto-submit never double-fails.
    if (session.status === 'FINISHED') {
      const result = await prisma.examResult.findUnique({ where: { sessionId: session.id } });
      if (result) {
        res.json({ success: true, result, alreadyFinished: true });
        return;
      }
      throw new AppError(400, 'Session already finished');
    }
    if (session.status !== 'STARTED') throw new AppError(400, 'Session not in progress');

    // Deadline passed while the station was away or slow: grade and finish now.
    const auto = await finishIfExpired(session.id);
    if (auto) {
      res.json({ success: true, result: auto, autoSubmitted: true });
      return;
    }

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

async function buildExamResponse(sessionId: string) {
  const session = await prisma.examSession.findUnique({
    where: { id: sessionId },
    include: {
      exam: true,
      candidate: { select: { id: true, firstName: true, lastName: true, middleName: true, nationalId: true, photoPath: true, preferredLang: true } },
      answers: { include: { question: { select: { id: true, number: true, imagePath: true, correctLetter: true, optionImageA: true, optionImageB: true, optionImageC: true, optionImageD: true } } } },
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
    optionImages: {
      A: a.question.optionImageA,
      B: a.question.optionImageB,
      C: a.question.optionImageC,
      D: a.question.optionImageD,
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

type GradedResult = Awaited<ReturnType<typeof gradeSession>>;

// Authoritative exam deadline: grade + finish a STARTED session once its timer
// (startedAt + exam.timerMinutes) has elapsed. Returns the graded result, or
// null while the session is still within its window. This protects against a
// station going offline or a stale client timer.
async function finishIfExpired(sessionId: string): Promise<GradedResult | null> {
  const session = await prisma.examSession.findUnique({
    where: { id: sessionId },
    include: { exam: true },
  });
  if (!session || session.status !== 'STARTED' || !session.startedAt) return null;
  const minutes = session.durationMinutes ?? session.exam.timerMinutes;
  const deadline = new Date(session.startedAt.getTime() + minutes * 60 * 1000);
  if (Date.now() < deadline.getTime()) return null;

  const result = await gradeSession(session.id);
  await prisma.examSession.update({
    where: { id: session.id },
    data: { status: 'FINISHED', endedAt: new Date(), timeRemaining: 0 },
  });
  if (session.pcId) {
    await prisma.pc.update({ where: { id: session.pcId }, data: { status: 'FREE' } });
  }
  return result;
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