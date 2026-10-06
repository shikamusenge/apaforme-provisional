import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAdmin } from '../middleware/auth.js';

const router = Router();
router.use(requireAdmin);

/**
 * Live overview: every PC with its current state, the candidate sitting on it,
 * and the in-progress/finished session if any.
 */
router.get('/', async (_req, res, next) => {
  try {
    const [pcs, sessions] = await Promise.all([
      prisma.pc.findMany({
        orderBy: { code: 'asc' },
        include: {
          candidate: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoPath: true,
              maxTrials: true,
              durationMinutes: true,
              course: { select: { id: true, code: true, titles: true } },
              assignedExam: { select: { id: true, title: true, status: true } },
            },
          },
        },
      }),
      prisma.examSession.findMany({
        include: {
          exam: { select: { id: true, title: true } },
          candidate: { select: { id: true, firstName: true, lastName: true, photoPath: true } },
          pc: { select: { id: true, code: true } },
          result: true,
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    const byPc = new Map<string, typeof sessions[number][]>();
    for (const s of sessions) {
      if (s.pc) {
        const arr = byPc.get(s.pc.code) ?? [];
        arr.push(s);
        byPc.set(s.pc.code, arr);
      }
    }

    const grid = pcs.map((pc) => {
      const pcSessions = byPc.get(pc.code) ?? [];
      const active = pcSessions.find((s) => s.status === 'STARTED');
      const finished = pcSessions
        .filter((s) => s.status === 'FINISHED')
        .sort((a, b) => (b.endedAt?.getTime() ?? 0) - (a.endedAt?.getTime() ?? 0))[0];
      return {
        id: pc.id,
        code: pc.code,
        name: pc.name,
        status: pc.status,
        candidate: pc.candidate
          ? {
              ...pc.candidate,
              courseTitle: pc.candidate.course
                ? (pc.candidate.course.titles.find((x) => x.lang === 'EN')?.title ??
                  pc.candidate.course.titles[0]?.title ??
                  pc.candidate.course.code)
                : null,
            }
          : null,
        lastActiveAt: pc.lastActiveAt,
        activeSession: active
          ? {
              id: active.id,
              examTitle: active.exam.title,
              startedAt: active.startedAt,
              timeRemaining: active.timeRemaining,
            }
          : null,
        lastResult: finished
          ? {
              id: finished.id,
              examTitle: finished.exam.title,
              result: finished.result ? {
                passed: finished.result.passed,
                scorePercent: finished.result.scorePercent,
                correctCount: finished.result.correctCount,
                totalQuestions: finished.result.totalQuestions,
              } : null,
              endedAt: finished.endedAt,
            }
          : null,
      };
    });

    const total = await prisma.examSession.count();
    const activeCount = await prisma.examSession.count({ where: { status: 'STARTED' } });
    const finishedCount = await prisma.examSession.count({ where: { status: 'FINISHED' } });

    res.json({
      success: true,
      data: {
        summary: {
          totalPcs: pcs.length,
          busyPcs: pcs.filter((p) => p.status === 'BUSY').length,
          freePcs: pcs.filter((p) => p.status === 'FREE').length,
          totalSessions: total,
          activeSessions: activeCount,
          finishedSessions: finishedCount,
        },
        grid,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;