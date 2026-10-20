import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAdmin } from '../middleware/auth.js';

const router = Router();
router.use(requireAdmin);

/**
 * Reporting overview for the admin. Everything is derived from the rows we
 * already keep (sessions, results, certificates, payments, progress) so this
 * endpoint stays read-only and needs no extra tables.
 *
 * `?days=` bounds the trend window (7..90, default 30). The KPI snapshot and
 * the per-exam / per-course / per-PC breakdowns are all-time.
 */
router.get('/', async (req, res, next) => {
  try {
    const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [
      candidatesTotal,
      candidatesActive,
      candidatesBlocked,
      pcsTotal,
      pcsBusy,
      coursesTotal,
      coursesPublished,
      examsTotal,
      examsActive,
      sessionsTotal,
      sessionsStarted,
      sessionsFinished,
      certificatesAwarded,
      paymentsSuccess,
      revenueAgg,
      lessonsCompleted,
    ] = await Promise.all([
      prisma.candidate.count(),
      prisma.candidate.count({ where: { status: 'ACTIVE' } }),
      prisma.candidate.count({ where: { status: 'BLOCKED' } }),
      prisma.pc.count(),
      prisma.pc.count({ where: { status: 'BUSY' } }),
      prisma.course.count(),
      prisma.course.count({ where: { status: 'PUBLISHED' } }),
      prisma.exam.count(),
      prisma.exam.count({ where: { status: 'ACTIVE' } }),
      prisma.examSession.count(),
      prisma.examSession.count({ where: { status: 'STARTED' } }),
      prisma.examSession.count({ where: { status: 'FINISHED' } }),
      prisma.certificate.count(),
      prisma.payment.count({ where: { status: 'SUCCESS' } }),
      prisma.payment.aggregate({ where: { status: 'SUCCESS' }, _sum: { amount: true } }),
      prisma.lessonProgress.count({ where: { completedAt: { not: null } } }),
    ]);

    // Every graded attempt, with just enough context to roll it up per exam,
    // per course and per day without a second round-trip per group.
    const results = await prisma.examResult.findMany({
      select: {
        passed: true,
        scorePercent: true,
        awardedAt: true,
        session: {
          select: {
            examId: true,
            candidateId: true,
            exam: { select: { courseId: true } },
          },
        },
      },
    });

    const attempts = results.length;
    const passedCount = results.filter((r) => r.passed).length;
    const scoreSum = results.reduce((a, r) => a + r.scorePercent, 0);
    const avgScore = attempts ? Math.round(scoreSum / attempts) : 0;
    const bestScore = attempts ? Math.round(Math.max(...results.map((r) => r.scorePercent))) : 0;
    const passRate = attempts ? Math.round((passedCount / attempts) * 100) : 0;

    // ---- per exam ----
    const exams = await prisma.exam.findMany({
      select: {
        id: true,
        title: true,
        status: true,
        isFinal: true,
        passPercent: true,
        course: { select: { code: true, titles: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    type ExamAgg = { attempts: number; passed: number; sum: number; best: number; candidates: Set<string> };
    const byExam = new Map<string, ExamAgg>();
    for (const r of results) {
      const id = r.session.examId;
      const agg = byExam.get(id) ?? { attempts: 0, passed: 0, sum: 0, best: 0, candidates: new Set<string>() };
      agg.attempts++;
      agg.sum += r.scorePercent;
      if (r.passed) agg.passed++;
      if (r.scorePercent > agg.best) agg.best = r.scorePercent;
      agg.candidates.add(r.session.candidateId);
      byExam.set(id, agg);
    }
    const examPerformance = exams
      .map((ex) => {
        const agg = byExam.get(ex.id);
        const a = agg ?? { attempts: 0, passed: 0, sum: 0, best: 0, candidates: new Set<string>() };
        return {
          id: ex.id,
          title: ex.title,
          status: ex.status,
          isFinal: ex.isFinal,
          passPercent: ex.passPercent,
          courseTitle: ex.course
            ? (ex.course.titles.find((x) => x.lang === 'EN')?.title ?? ex.course.titles[0]?.title ?? ex.course.code)
            : null,
          attempts: a.attempts,
          candidates: a.candidates.size,
          passed: a.passed,
          passRate: a.attempts ? Math.round((a.passed / a.attempts) * 100) : 0,
          avgScore: a.attempts ? Math.round(a.sum / a.attempts) : 0,
          bestScore: Math.round(a.best),
        };
      })
      .sort((a, b) => b.attempts - a.attempts || a.title.localeCompare(b.title));

    // ---- per course ----
    const courses = await prisma.course.findMany({
      select: {
        id: true,
        code: true,
        status: true,
        titles: true,
        _count: { select: { candidates: true } },
      },
      orderBy: { code: 'asc' },
    });
    type CourseAgg = { attempts: number; passed: number; sum: number };
    const byCourse = new Map<string, CourseAgg>();
    for (const r of results) {
      const courseId = r.session.exam.courseId;
      if (!courseId) continue;
      const agg = byCourse.get(courseId) ?? { attempts: 0, passed: 0, sum: 0 };
      agg.attempts++;
      if (r.passed) agg.passed++;
      agg.sum += r.scorePercent;
      byCourse.set(courseId, agg);
    }
    const certsByCourse = await prisma.certificate.groupBy({
      by: ['courseId'],
      _count: { _all: true },
    });
    const certMap = new Map(certsByCourse.map((c) => [c.courseId, c._count._all]));
    const coursePerformance = courses
      .map((c) => {
        const agg = byCourse.get(c.id) ?? { attempts: 0, passed: 0, sum: 0 };
        return {
          id: c.id,
          code: c.code,
          status: c.status,
          title: c.titles.find((x) => x.lang === 'EN')?.title ?? c.titles[0]?.title ?? c.code,
          enrolled: c._count.candidates,
          certificates: certMap.get(c.id) ?? 0,
          attempts: agg.attempts,
          passed: agg.passed,
          passRate: agg.attempts ? Math.round((agg.passed / agg.attempts) * 100) : 0,
          avgScore: agg.attempts ? Math.round(agg.sum / agg.attempts) : 0,
        };
      })
      .sort((a, b) => b.enrolled - a.enrolled || b.attempts - a.attempts || a.code.localeCompare(b.code));

    // ---- per PC ----
    const pcs = await prisma.pc.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        lastActiveAt: true,
        candidate: { select: { firstName: true, lastName: true } },
        _count: { select: { sessions: true } },
      },
      orderBy: { code: 'asc' },
    });
    const pcUtilization = pcs
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        status: p.status,
        sessions: p._count.sessions,
        lastActiveAt: p.lastActiveAt,
        candidateName: p.candidate ? `${p.candidate.firstName} ${p.candidate.lastName}` : null,
      }))
      .sort((a, b) => b.sessions - a.sessions || a.code.localeCompare(b.code));

    // ---- trend (graded attempts per day) ----
    const trendMap = new Map<string, { attempts: number; passed: number }>();
    const dayKey = (d: Date) => d.toISOString().slice(0, 10);
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      trendMap.set(dayKey(d), { attempts: 0, passed: 0 });
    }
    for (const r of results) {
      if (r.awardedAt < since) continue;
      const key = dayKey(r.awardedAt);
      const bucket = trendMap.get(key);
      if (!bucket) continue;
      bucket.attempts++;
      if (r.passed) bucket.passed++;
    }
    const trend = [...trendMap.entries()].map(([date, v]) => ({
      date,
      attempts: v.attempts,
      passed: v.passed,
      passRate: v.attempts ? Math.round((v.passed / v.attempts) * 100) : 0,
    }));

    res.json({
      success: true,
      data: {
        range: { days, since: since.toISOString() },
        kpis: {
          candidates: { total: candidatesTotal, active: candidatesActive, blocked: candidatesBlocked },
          pcs: { total: pcsTotal, busy: pcsBusy },
          courses: { total: coursesTotal, published: coursesPublished },
          exams: { total: examsTotal, active: examsActive },
          sessions: { total: sessionsTotal, started: sessionsStarted, finished: sessionsFinished },
          results: { attempts, passed: passedCount, passRate, avgScore, bestScore },
          certificates: certificatesAwarded,
          payments: { count: paymentsSuccess, revenue: revenueAgg._sum.amount ?? 0 },
          lessons: { completed: lessonsCompleted },
        },
        examPerformance,
        coursePerformance,
        pcUtilization,
        trend,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
