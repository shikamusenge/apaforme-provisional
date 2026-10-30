import { prisma } from './prisma.js';
import { AppError } from './errors.js';
import { finishIfExpired, gradeSession, type GradedResult } from './examGrading.js';
import { sampleQuestions, shuffle } from '../utils/helpers.js';

type Letter = 'A' | 'B' | 'C' | 'D';

export interface LessonExamMeta {
  id: string;
  title: string;
  timerMinutes: number;
  passPercent: number;
  numQuestions: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
}

export interface LessonExamState {
  exam: LessonExamMeta;
  /** The candidate already passed this lesson's exam. */
  passed: boolean;
  /** Finished attempts (used against the course's lessonMaxTrials). */
  attemptsUsed: number;
  bestPercent: number | null;
  /** 0 = unlimited. */
  maxTrials: number;
  passPercent: number;
  /** Attempts remain and the lesson is not passed yet. */
  canAttempt: boolean;
  /** A started attempt exists and should be resumed instead of a new one. */
  inProgressSessionId: string | null;
}

const META_SELECT = {
  id: true,
  title: true,
  timerMinutes: true,
  passPercent: true,
  numQuestions: true,
  shuffleQuestions: true,
  shuffleOptions: true,
} as const;

/** The active exam attached to a lesson, if any. */
export async function lessonExamMeta(lessonId: string): Promise<LessonExamMeta | null> {
  return prisma.exam.findFirst({
    where: { lessonId, status: 'ACTIVE' },
    select: META_SELECT,
  });
}

/**
 * The course rules that govern a lesson. When the lesson appears in several
 * courses the first published one wins (same precedence as lessonGate).
 */
async function lessonRules(lessonId: string): Promise<{ maxTrials: number; passPercent: number }> {
  const links = await prisma.courseLesson.findMany({
    where: { lessonId, course: { status: 'PUBLISHED' } },
    orderBy: [{ course: { order: 'asc' } }, { order: 'asc' }],
    select: { course: { select: { lessonMaxTrials: true, lessonPassPercent: true } } },
    take: 1,
  });
  const course = links[0]?.course;
  return {
    maxTrials: course?.lessonMaxTrials ?? 0,
    passPercent: course?.lessonPassPercent ?? 80,
  };
}

/** Attempt/pass state of one lesson's exam for a candidate. */
export async function lessonExamState(candidateId: string, lessonId: string): Promise<LessonExamState | null> {
  const exam = await lessonExamMeta(lessonId);
  if (!exam) return null;

  const [results, sessions, rules] = await Promise.all([
    prisma.examResult.findMany({
      where: { session: { examId: exam.id, candidateId } },
      select: { passed: true, scorePercent: true, sessionId: true, awardedAt: true },
      orderBy: { awardedAt: 'asc' },
    }),
    prisma.examSession.findMany({
      where: { examId: exam.id, candidateId },
      select: { id: true, status: true },
      orderBy: { createdAt: 'desc' },
    }),
    lessonRules(lessonId),
  ]);

  const passed = results.some((r) => r.passed);
  const bestPercent = results.length ? Math.max(...results.map((r) => r.scorePercent)) : null;
  const attemptsUsed = sessions.filter((s) => s.status === 'FINISHED').length;
  const inProgress = sessions.find((s) => s.status === 'STARTED')?.id ?? null;
  const maxTrials = rules.maxTrials;
  const canAttempt = !passed && (maxTrials <= 0 || attemptsUsed < maxTrials);

  return {
    exam,
    passed,
    attemptsUsed,
    bestPercent,
    maxTrials,
    passPercent: exam.passPercent,
    canAttempt,
    inProgressSessionId: inProgress,
  };
}

/**
 * Batch variant used by the course dashboards: one query for all lesson exams,
 * one for their results/sessions.
 */
export async function lessonExamStates(
  candidateId: string,
  lessonIds: string[],
): Promise<Map<string, LessonExamState>> {
  const out = new Map<string, LessonExamState>();
  if (lessonIds.length === 0) return out;

  const exams = await prisma.exam.findMany({
    where: { lessonId: { in: lessonIds }, status: 'ACTIVE' },
    select: { ...META_SELECT, lessonId: true },
  });
  if (exams.length === 0) return out;

  const examIds = exams.map((e) => e.id);
  const [results, sessions] = await Promise.all([
    prisma.examResult.findMany({
      where: { session: { examId: { in: examIds }, candidateId } },
      select: { passed: true, scorePercent: true, session: { select: { examId: true } } },
    }),
    prisma.examSession.findMany({
      where: { examId: { in: examIds }, candidateId },
      select: { id: true, status: true, examId: true },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const rules = await prisma.courseLesson.findMany({
    where: { lessonId: { in: lessonIds }, course: { status: 'PUBLISHED' } },
    orderBy: [{ course: { order: 'asc' } }, { order: 'asc' }],
    select: {
      lessonId: true,
      course: { select: { lessonMaxTrials: true, lessonPassPercent: true } },
    },
  });
  const ruleByLesson = new Map<string, { maxTrials: number; passPercent: number }>();
  for (const r of rules) {
    if (!ruleByLesson.has(r.lessonId)) {
      ruleByLesson.set(r.lessonId, {
        maxTrials: r.course.lessonMaxTrials,
        passPercent: r.course.lessonPassPercent,
      });
    }
  }

  for (const exam of exams) {
    if (!exam.lessonId) continue;
    const ownResults = results.filter((r) => r.session.examId === exam.id);
    const ownSessions = sessions.filter((s) => s.examId === exam.id);
    const rule = ruleByLesson.get(exam.lessonId) ?? { maxTrials: 0, passPercent: 80 };
    const passed = ownResults.some((r) => r.passed);
    const attemptsUsed = ownSessions.filter((s) => s.status === 'FINISHED').length;
    const inProgress = ownSessions.find((s) => s.status === 'STARTED')?.id ?? null;
    out.set(exam.lessonId, {
      exam: {
        id: exam.id,
        title: exam.title,
        timerMinutes: exam.timerMinutes,
        passPercent: exam.passPercent,
        numQuestions: exam.numQuestions,
        shuffleQuestions: exam.shuffleQuestions,
        shuffleOptions: exam.shuffleOptions,
      },
      passed,
      attemptsUsed,
      bestPercent: ownResults.length ? Math.max(...ownResults.map((r) => r.scorePercent)) : null,
      maxTrials: rule.maxTrials,
      passPercent: exam.passPercent,
      canAttempt: !passed && (rule.maxTrials <= 0 || attemptsUsed < rule.maxTrials),
      inProgressSessionId: inProgress,
    });
  }

  return out;
}

/** Choose the question ids for a fresh attempt (linked set, else bank sample). */
async function pickQuestionIds(examId: string): Promise<string[]> {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: {
      numQuestions: true,
      shuffleQuestions: true,
      questions: { select: { questionId: true, order: true } },
    },
  });
  if (!exam) throw new AppError(404, 'Exam not found');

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
      where: { correctLetter: { not: null }, customExamId: null },
      select: { id: true },
    });
    questionIds = sampleQuestions(
      all.map((q) => q.id),
      Math.min(exam.numQuestions, all.length),
    );
    if (exam.shuffleQuestions) questionIds = shuffle(questionIds);
  }
  return questionIds;
}

async function ensureOwnSession(sessionId: string, candidateId: string) {
  const session = await prisma.examSession.findUnique({
    where: { id: sessionId },
    include: { exam: true },
  });
  if (!session) throw new AppError(404, 'Session not found');
  if (session.candidateId !== candidateId) throw new AppError(403, 'Not your session');
  return session;
}

/**
 * Start (or resume) the lesson's exam. The course's lessonMaxTrials caps the
 * number of finished attempts; a candidate who already passed cannot restart.
 */
export async function startLessonExam(candidateId: string, lessonId: string, pcId?: string | null) {
  const exam = await prisma.exam.findFirst({
    where: { lessonId, status: 'ACTIVE' },
    include: { questions: { select: { questionId: true, order: true } } },
  });
  if (!exam) throw new AppError(404, 'This lesson does not have an exam yet.');
  if (exam.questions.length === 0) {
    const bank = await prisma.question.count({ where: { correctLetter: { not: null }, customExamId: null } });
    if (bank === 0) throw new AppError(400, 'This exam has no questions yet.');
  }

  const rules = await lessonRules(lessonId);

  // Resume an in-progress attempt first (does not spend a new attempt).
  const existing = await prisma.examSession.findFirst({
    where: { examId: exam.id, candidateId },
    orderBy: { createdAt: 'desc' },
  });
  if (existing?.status === 'STARTED') {
    const expired = await finishIfExpired(existing.id);
    if (!expired) {
      const payload = await buildLessonExamPayload(existing.id, candidateId);
      return { resumed: true, ...payload };
    }
  }

  const results = await prisma.examResult.findMany({
    where: { session: { examId: exam.id, candidateId } },
    select: { passed: true },
  });
  if (results.some((r) => r.passed)) throw new AppError(403, 'You already passed this lesson exam.');

  const attemptsUsed = await prisma.examSession.count({
    where: { examId: exam.id, candidateId, status: 'FINISHED' },
  });
  if (rules.maxTrials > 0 && attemptsUsed >= rules.maxTrials) {
    throw new AppError(
      403,
      `You have used all ${rules.maxTrials} attempts for this lesson exam. Ask an administrator to reset this lesson.`,
    );
  }

  const questionIds = await pickQuestionIds(exam.id);
  const session = await prisma.examSession.create({
    data: {
      examId: exam.id,
      candidateId,
      pcId: pcId ?? null,
      status: 'STARTED',
      startedAt: new Date(),
      durationMinutes: exam.timerMinutes,
      timeRemaining: exam.timerMinutes * 60,
    },
  });
  if (questionIds.length) {
    await prisma.examAnswer.createMany({
      data: questionIds.map((questionId) => ({ sessionId: session.id, questionId })),
    });
  }

  const payload = await buildLessonExamPayload(session.id, candidateId);
  return { resumed: false, ...payload };
}

/** The student-facing payload of one lesson-exam attempt. */
export async function buildLessonExamPayload(sessionId: string, candidateId: string) {
  const session = await prisma.examSession.findUnique({
    where: { id: sessionId },
    include: {
      exam: true,
      candidate: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          middleName: true,
          nationalId: true,
          photoPath: true,
          preferredLang: true,
        },
      },
      answers: {
        include: {
          question: {
            select: {
              id: true,
              number: true,
              imagePath: true,
              correctLetter: true,
              optionImageA: true,
              optionImageB: true,
              optionImageC: true,
              optionImageD: true,
            },
          },
        },
      },
    },
  });
  if (!session) throw new AppError(404, 'Session not found');
  if (session.candidateId !== candidateId) throw new AppError(403, 'Not your session');

  const questionIds = session.answers.map((a) => a.questionId);
  const contents = await prisma.questionContent.findMany({ where: { questionId: { in: questionIds } } });
  const contentMap = new Map<string, Record<string, { text: string; optionA: string; optionB: string; optionC: string; optionD: string }>>();
  for (const c of contents) {
    const byLang = contentMap.get(c.questionId) ?? {};
    byLang[c.lang] = { text: c.text, optionA: c.optionA, optionB: c.optionB, optionC: c.optionC, optionD: c.optionD };
    contentMap.set(c.questionId, byLang);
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

/** Save one pick. The exam clock is authoritative, so an overdue attempt is
 *  graded and finished here instead of accepting the answer. */
export async function saveLessonExamAnswer(
  candidateId: string,
  sessionId: string,
  questionId: string,
  letter: Letter | null,
  timeRemaining?: number,
) {
  const session = await ensureOwnSession(sessionId, candidateId);
  if (session.status !== 'STARTED') throw new AppError(400, 'Session not in progress');

  const auto = await finishIfExpired(session.id);
  if (auto) throw new AppError(400, 'Time is up — the exam was submitted automatically.');

  const onPaper = await prisma.examAnswer.findUnique({
    where: { sessionId_questionId: { sessionId: session.id, questionId } },
    select: { id: true },
  });
  if (!onPaper) throw new AppError(400, 'That question is not part of this exam.');

  const question = await prisma.question.findUnique({ where: { id: questionId }, select: { correctLetter: true } });
  if (!question) throw new AppError(404, 'Question not found');
  const isCorrect = letter ? (question.correctLetter ? letter === question.correctLetter : null) : null;

  const answer = await prisma.examAnswer.update({
    where: { id: onPaper.id },
    data: { selectedLetter: letter, isCorrect, answeredAt: letter ? new Date() : null },
  });

  if (typeof timeRemaining === 'number') {
    await prisma.examSession.update({
      where: { id: session.id },
      data: { timeRemaining, lastActiveAt: new Date() },
    });
  }

  return answer;
}

/** Grade and finish an attempt (idempotent when it already finished). */
export async function submitLessonExam(candidateId: string, sessionId: string): Promise<GradedResult> {
  const session = await ensureOwnSession(sessionId, candidateId);

  if (session.status === 'FINISHED') {
    const result = await prisma.examResult.findUnique({ where: { sessionId: session.id } });
    if (result) return result;
    throw new AppError(400, 'Session already finished');
  }
  if (session.status !== 'STARTED') throw new AppError(400, 'Session not in progress');

  const auto = await finishIfExpired(session.id);
  if (auto) return auto;

  const result = await gradeSession(session.id);
  await prisma.examSession.update({
    where: { id: session.id },
    data: { status: 'FINISHED', endedAt: new Date(), timeRemaining: 0 },
  });
  return result;
}


export async function lessonExamHistory(candidateId: string, lessonId: string) {
  const exam = await lessonExamMeta(lessonId);
  if (!exam) return [];

  const sessions = await prisma.examSession.findMany({
    where: { examId: exam.id, candidateId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      status: true,
      createdAt: true,
      startedAt: true,
      endedAt: true,
      result: {
        select: {
          passed: true,
          scorePercent: true,
          correctCount: true,
          wrongCount: true,
          unansweredCount: true,
          totalQuestions: true,
          awardedAt: true,
        },
      },
    },
  });

  return sessions.map((s, idx) => ({
    id: s.id,
    attempt: idx + 1,
    status: s.status,
    createdAt: s.createdAt,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    result: s.result
      ? {
          passed: s.result.passed,
          scorePercent: s.result.scorePercent,
          correctCount: s.result.correctCount,
          wrongCount: s.result.wrongCount,
          unansweredCount: s.result.unansweredCount,
          totalQuestions: s.result.totalQuestions,
          awardedAt: s.result.awardedAt,
        }
      : null,
  }));
}


export interface LessonPracticeQuestion {
  id: string;
  number: number;
  imagePath: string | null;
  text: { en: string; fr: string; ki: string };
  options: {
    A: { en: string; fr: string; ki: string };
    B: { en: string; fr: string; ki: string };
    C: { en: string; fr: string; ki: string };
    D: { en: string; fr: string; ki: string };
  };
  optionImages: { A: string | null; B: string | null; C: string | null; D: string | null };
  correctLetter: Letter | null;
}

export async function practiceLessonExam(
  lessonId: string,
): Promise<{ exam: LessonExamMeta; questions: LessonPracticeQuestion[] }> {
  const exam = await prisma.exam.findFirst({
    where: { lessonId, status: 'ACTIVE' },
    select: META_SELECT,
  });
  if (!exam) throw new AppError(404, 'This lesson does not have an exam yet.');
  const questionIds = await pickQuestionIds(exam.id);
  if (questionIds.length === 0) return { exam, questions: [] };

  const rows = await prisma.question.findMany({
    where: { id: { in: questionIds } },
    select: {
      id: true,
      number: true,
      imagePath: true,
      correctLetter: true,
      optionImageA: true,
      optionImageB: true,
      optionImageC: true,
      optionImageD: true,
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));

  const contents = await prisma.questionContent.findMany({ where: { questionId: { in: questionIds } } });
  const contentMap = new Map<string, Record<string, { text: string; optionA: string; optionB: string; optionC: string; optionD: string }>>();
  for (const c of contents) {
    const byLang = contentMap.get(c.questionId) ?? {};
    byLang[c.lang] = { text: c.text, optionA: c.optionA, optionB: c.optionB, optionC: c.optionC, optionD: c.optionD };
    contentMap.set(c.questionId, byLang);
  }
  const langText = (id: string, field: 'text' | 'optionA' | 'optionB' | 'optionC' | 'optionD') => {
    const byLang = contentMap.get(id);
    return {
      en: byLang?.EN?.[field] ?? byLang?.FR?.[field] ?? byLang?.KI?.[field] ?? '',
      fr: byLang?.FR?.[field] ?? byLang?.EN?.[field] ?? byLang?.KI?.[field] ?? '',
      ki: byLang?.KI?.[field] ?? byLang?.EN?.[field] ?? byLang?.FR?.[field] ?? '',
    };
  };

  const questions = questionIds
    .map((id) => byId.get(id))
    .filter((q): q is NonNullable<typeof q> => Boolean(q))
    .map((q) => ({
      id: q.id,
      number: q.number,
      imagePath: q.imagePath,
      text: langText(q.id, 'text'),
      options: {
        A: langText(q.id, 'optionA'),
        B: langText(q.id, 'optionB'),
        C: langText(q.id, 'optionC'),
        D: langText(q.id, 'optionD'),
      },
      optionImages: { A: q.optionImageA, B: q.optionImageB, C: q.optionImageC, D: q.optionImageD },
      correctLetter: (q.correctLetter as Letter | null) ?? null,
    }));
  return { exam, questions };
}
