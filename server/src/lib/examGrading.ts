import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { AppError } from './errors.js';

export type GradedResult = Awaited<ReturnType<typeof gradeSession>>;

/**
 * Grade one session: count right/wrong/unanswered, persist the per-answer key,
 * and award the course certificate when the exam is a passing final exam.
 * Does not change the session status — callers decide when it is finished.
 */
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

  // Passing the final exam of a course awards the certificate (once per course).
  if (passed && session.exam.isFinal && session.exam.courseId) {
    const awarded = await prisma.certificate.findFirst({
      where: { candidateId: session.candidateId, courseId: session.exam.courseId },
      select: { id: true },
    });
    if (!awarded) {
      await prisma.certificate.create({
        data: {
          candidateId: session.candidateId,
          courseId: session.exam.courseId,
          sessionId,
          scorePercent: Math.round(scorePercent * 100) / 100,
          serial: `CRT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        },
      });
    }
  }

  return result;
}

/**
 * Authoritative exam deadline: grade + finish a STARTED session once its timer
 * (startedAt + duration) has elapsed. Returns the graded result, or null while
 * the session is still within its window. This protects against a station going
 * offline or a stale client timer.
 */
export async function finishIfExpired(sessionId: string): Promise<GradedResult | null> {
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
