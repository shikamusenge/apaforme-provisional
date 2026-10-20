import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { toLanguage } from '../utils/helpers.js';

const router = Router();
router.use(requireAdmin);

const UPLOAD_DIR = path.join(process.cwd(), 'uploads', 'candidates');

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, `cand-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!/image\/(jpeg|png|webp|jpg)/.test(file.mimetype)) cb(new AppError(400, 'Only jpeg/png/webp images allowed'));
    else cb(null, true);
  },
});

const candidateSchema = z.object({
  nationalId: z.string().min(2).max(64),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  middleName: z.string().max(100).optional().nullable(),
  preferredLang: z.enum(['KI', 'EN', 'FR']).optional(),
  photoPath: z.string().optional().nullable(),
  phone: z.string().max(20).optional().nullable(),
  password: z.string().min(6).max(200).optional(),
  status: z.enum(['ACTIVE', 'BLOCKED']).optional(),
  purchasedTrials: z.number().int().min(0).optional(),
  maxTrials: z.number().int().min(1).nullable().optional(),
  durationMinutes: z.number().int().min(1).nullable().optional(),
  courseId: z.string().optional().nullable(),
  assignedExamId: z.string().optional().nullable(),
});

router.get('/', async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const perPage = Math.min(100, Math.max(1, Number(req.query.perPage) || 20));

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { firstName: { contains: search } },
        { lastName: { contains: search } },
        { middleName: { contains: search } },
        { nationalId: { contains: search } },
      ];
    }
    if (status && (status === 'ACTIVE' || status === 'BLOCKED')) where.status = status;

    const [total, candidates] = await Promise.all([
      prisma.candidate.count({ where }),
      prisma.candidate.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
        include: ASSIGNMENT_INCLUDE,
      }),
    ]);

    const data = candidates.map((c) => ({
      ...c,
      courseTitle: c.course ? courseTitleOf(c.course) : null,
    }));
    res.json({ success: true, data, total, page, perPage });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const candidate = await prisma.candidate.findUnique({
      where: { id: req.params.id },
      include: {
        ...ASSIGNMENT_INCLUDE,
        sessions: { include: { exam: true, result: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!candidate) throw new AppError(404, 'Candidate not found');
    res.json({
      success: true,
      data: { ...candidate, courseTitle: candidate.course ? courseTitleOf(candidate.course) : null },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody((v) => candidateSchema.parse(v)), async (req, res, next) => {
  try {
    const data = req.body as z.infer<typeof candidateSchema>;
    const phone = data.phone?.trim() ? data.phone.replace(/\D/g, '') : null;
    if (phone) await assertPhoneFree(phone);
    const candidate = await prisma.candidate.create({
      data: {
        nationalId: data.nationalId,
        firstName: data.firstName,
        lastName: data.lastName,
        middleName: data.middleName || null,
        preferredLang: toLanguage(data.preferredLang || 'KI'),
        photoPath: data.photoPath || null,
        phone,
        passwordHash: data.password ? await bcrypt.hash(data.password, 10) : null,
      },
      include: { pc: true },
    });
    res.status(201).json({ success: true, data: candidate });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody((v) => candidateSchema.partial().parse(v)), async (req, res, next) => {
  try {
    const data = req.body as Record<string, unknown>;
    if (data.preferredLang) data.preferredLang = toLanguage(String(data.preferredLang));
    const password = typeof data.password === 'string' ? data.password : undefined;
    delete data.password;
    if (typeof data.phone === 'string') {
      const digits = data.phone.trim() ? data.phone.replace(/\D/g, '') : null;
      if (digits) await assertPhoneFree(digits, req.params.id);
      data.phone = digits;
    }
    if (typeof data.courseId === 'string' && data.courseId) {
      if (!(await prisma.course.findUnique({ where: { id: data.courseId }, select: { id: true } })))
        throw new AppError(400, 'Course not found');
    }
    if (typeof data.assignedExamId === 'string' && data.assignedExamId) {
      if (!(await prisma.exam.findFirst({ where: { id: data.assignedExamId, lessonId: null }, select: { id: true } })))
        throw new AppError(400, 'Exam not found');
    }
    const candidate = await prisma.candidate.update({
      where: { id: req.params.id },
      data: {
        ...data,
        ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}),
      },
      include: { pc: true },
    });
    res.json({ success: true, data: candidate });
  } catch (err) {
    next(err);
  }
});

/** The portal logs in on phone, so it must be unique across candidates. */
async function assertPhoneFree(phone: string, exceptId?: string): Promise<void> {
  const clash = await prisma.candidate.findFirst({ where: { phone, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  if (clash) throw new AppError(409, `Phone ${phone} is already used by ${clash.firstName} ${clash.lastName}.`);
}

router.delete('/:id', async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      const sessions = await tx.examSession.findMany({
        where: { candidateId: req.params.id },
        select: { id: true },
      });
      const sessionIds = sessions.map((s) => s.id);
      await tx.examAnswer.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await tx.examResult.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await tx.examSession.deleteMany({ where: { id: { in: sessionIds } } });
      await tx.pc.updateMany({
        where: { candidateId: req.params.id },
        data: { candidateId: null, status: 'FREE' },
      });
      await tx.candidate.delete({ where: { id: req.params.id } });
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/photo', upload.single('photo'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError(400, 'No file uploaded');
    const candidate = await prisma.candidate.update({
      where: { id: req.params.id },
      data: { photoPath: `/uploads/candidates/${req.file.filename}` },
    });
    res.json({ success: true, data: candidate });
  } catch (err) {
    next(err);
  }
});

const assignPcSchema = z.object({
  pcId: z.string().min(1),
  maxTrials: z.number().int().min(1).max(99).optional().nullable(),
  durationMinutes: z.number().int().min(1).max(600).optional().nullable(),
  courseId: z.string().optional().nullable(),
  examId: z.string().optional().nullable(),
});

// The relations the admin UI needs everywhere a candidate is shown.
const ASSIGNMENT_INCLUDE = {
  pc: { select: { id: true, code: true, name: true } },
  course: { select: { id: true, code: true, titles: true } },
  assignedExam: { select: { id: true, title: true, status: true, numQuestions: true, timerMinutes: true, passPercent: true } },
} as const;

/** Display title for a course, falling back to its code. */
function courseTitleOf(course: { code: string; titles: { lang: string; title: string }[] }): string {
  return course.titles.find((x) => x.lang === 'EN')?.title ?? course.titles[0]?.title ?? course.code;
}

/**
 * Resolve the course/exam pair an admin picked. An exam must belong to the
 * course it is assigned under; a lone exam is accepted and its own course used.
 */
async function resolveAssignment(courseId?: string | null, examId?: string | null) {
  let exam: { id: string; title: string; status: string; courseId: string | null } | null = null;
  if (examId) {
    exam = await prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, title: true, status: true, courseId: true },
    });
    if (!exam) throw new AppError(400, 'Exam not found');
    if (exam.status !== 'ACTIVE') throw new AppError(400, 'Only an active exam can be assigned to a candidate.');
  }

  let courseIdResolved: string | null = null;
  if (courseId) {
    const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!course) throw new AppError(400, 'Course not found');
    courseIdResolved = course.id;
  } else if (exam?.courseId) {
    courseIdResolved = exam.courseId;
  }

  if (exam && courseIdResolved && exam.courseId !== courseIdResolved) {
    throw new AppError(400, 'That exam does not belong to the selected course.');
  }
  return { courseId: courseIdResolved, examId: exam?.id ?? null };
}

router.post('/:id/assign-pc', validateBody((v) => assignPcSchema.parse(v)), async (req, res, next) => {
  try {
    const { pcId, maxTrials, durationMinutes, courseId, examId } = req.body as z.infer<typeof assignPcSchema>;
    const candidate = await prisma.candidate.findUnique({
      where: { id: req.params.id },
      include: { pc: { select: { id: true } } },
    });
    if (!candidate) throw new AppError(404, 'Candidate not found');

    const assignment = await resolveAssignment(courseId, examId);
    const rules = {
      maxTrials: maxTrials ?? null,
      durationMinutes: durationMinutes ?? null,
      assignedAt: new Date(),
      courseId: assignment.courseId,
      assignedExamId: assignment.examId,
    };

    // Re-assigning to the same PC is still a real assignment: it refreshes the
    // attempt budget (assignedAt) and the per-assignment rules.
    if (candidate.pc?.id === pcId) {
      const already = await prisma.$transaction(async (tx) => {
        const cand = await tx.candidate.update({
          where: { id: candidate.id },
          data: rules,
          include: { ...ASSIGNMENT_INCLUDE, pc: true },
        });
        const updatedPc = await tx.pc.update({ where: { id: pcId }, data: { status: 'BUSY' } });
        return { cand, updatedPc };
      });
      res.json({ success: true, candidate: already.cand, pc: already.updatedPc });
      return;
    }

    const pc = await prisma.pc.findUnique({ where: { id: pcId } });
    if (!pc) throw new AppError(404, 'PC not found');

    const updated = await prisma.$transaction(async (tx) => {
      // free the candidate's previous PC if any
      if (candidate.pc) {
        await tx.pc.update({ where: { id: candidate.pc.id }, data: { candidateId: null, status: 'FREE' } });
      }
      // free the target PC of its previous candidate if any
      await tx.pc.updateMany({ where: { code: pc.code }, data: { candidateId: null } });
      // hook the candidate to the target PC
      const cand = await tx.candidate.update({
        where: { id: candidate.id },
        data: {
          ...rules,
          pc: { connect: { id: pc.id } },
        },
        include: { ...ASSIGNMENT_INCLUDE, pc: true },
      });
      const updatedPc = await tx.pc.update({
        where: { id: pc.id },
        data: { status: 'BUSY' },
      });
      return { cand, updatedPc };
    });

    res.json({ success: true, candidate: updated.cand, pc: updated.updatedPc });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/release-pc', async (req, res, next) => {
  try {
    const candidate = await prisma.candidate.findUnique({
      where: { id: req.params.id },
      include: { pc: { select: { id: true, code: true } } },
    });
    if (!candidate) throw new AppError(404, 'Candidate not found');

    if (candidate.pc) {
      await prisma.pc.update({
        where: { id: candidate.pc.id },
        data: { candidateId: null, status: 'FREE' },
      });
    }
    // Releasing the station also lifts the course/exam lock so the freed
    // candidate is not left pointing at an assignment they can no longer sit.
    const updated = await prisma.candidate.update({
      where: { id: candidate.id },
      data: { pc: { disconnect: true }, courseId: null, assignedExamId: null, assignedAt: null },
      include: { ...ASSIGNMENT_INCLUDE, pc: true },
    });
    res.json({ success: true, candidate: updated });
  } catch (err) {
    next(err);
  }
});

// Sequentially-unlocked lessons lock again once attempts run out; an admin
// resets the candidate's exercises so they can try again.
router.post('/:id/reset-lessons', validateBody((v) => z.object({ courseId: z.string().optional() }).parse(v)), async (req, res, next) => {
  try {
    const candidate = await prisma.candidate.findUnique({
      where: { id: req.params.id },
      select: { id: true, courseId: true },
    });
    if (!candidate) throw new AppError(404, 'Candidate not found');
    const body = req.body as { courseId?: string };
    const courseId = body.courseId ?? candidate.courseId ?? undefined;
    if (!courseId) throw new AppError(400, 'This candidate has no course assigned yet.');

    const links = await prisma.courseLesson.findMany({ where: { courseId }, select: { lessonId: true } });
    const lessonIds = links.map((l) => l.lessonId);
    const [answers, progress] = await prisma.$transaction([
      prisma.lessonQuizAnswer.deleteMany({ where: { candidateId: candidate.id, lessonId: { in: lessonIds } } }),
      prisma.lessonProgress.updateMany({
        where: { candidateId: candidate.id, lessonId: { in: lessonIds } },
        data: { quizAttempts: 0, answeredCount: 0, correctCount: 0, lastPercent: null, bestPercent: null, contentRead: false, completedAt: null },
      }),
    ]);
    res.json({ success: true, lessonsReset: lessonIds.length, answersCleared: answers.count, rowsReset: progress.count });
  } catch (err) {
    next(err);
  }
});

/** Per-candidate history: every exam attempt plus the course-lesson standing. */
router.get('/:id/history', async (req, res, next) => {
  try {
    const candidate = await prisma.candidate.findUnique({
      where: { id: req.params.id },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!candidate) throw new AppError(404, 'Candidate not found');

    const [results, lessons] = await Promise.all([
      prisma.examResult.findMany({
        where: { session: { candidateId: candidate.id } },
        include: { session: { include: { exam: { select: { id: true, title: true, passPercent: true } }, pc: { select: { code: true } } } } },
        orderBy: { awardedAt: 'desc' },
      }),
      prisma.lessonProgress.findMany({
        where: { candidateId: candidate.id },
        include: { lesson: { select: { slug: true } } },
        orderBy: { completedAt: 'desc' },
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
          passed: r.passed,
          scorePercent: r.scorePercent,
          correctCount: r.correctCount,
          totalQuestions: r.totalQuestions,
          awardedAt: r.awardedAt,
          pcCode: r.session.pc?.code ?? null,
        })),
        lessons: lessons.map((p) => ({
          lessonId: p.lessonId,
          lessonSlug: p.lesson.slug,
          contentRead: p.contentRead,
          bestPercent: p.bestPercent,
          quizAttempts: p.quizAttempts,
          completedAt: p.completedAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;