import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const LANGS = ['KI', 'EN', 'FR'] as const;
type Lang = (typeof LANGS)[number];

interface LessonRow {
  id: string;
  slug: string;
  category: string | null;
  coverPath: string | null;
  status: string;
  titles: { lang: string; title: string; summary: string | null }[];
}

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

function slugify(input: string): string {  return (
    input
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 40) || 'course'
  );
}

/** A course's lessons in display order, each with its title resolved for a language. */
function lessonsOf(
  links: { order: number; lesson: LessonRow }[],
  lang: Lang,
): { id: string; slug: string; category: string | null; coverPath: string | null; status: string; title: string; summary: string }[] {
  return links
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((link) => ({
      id: link.lesson.id,
      slug: link.lesson.slug,
      category: link.lesson.category,
      coverPath: link.lesson.coverPath,
      status: link.lesson.status,
      title: pickLang(link.lesson.titles, lang, 'title') ?? link.lesson.slug,
      summary: pickLang(link.lesson.titles, lang, 'summary') ?? '',
    }));
}

// ---------------------------------------------------------------------------
// Public: /api/courses — published courses only
// ---------------------------------------------------------------------------
export const coursesRouter = Router();

coursesRouter.get('/', async (req, res, next) => {
  try {
    const lang = parseLang(req.query.lang);
    const courses = await prisma.course.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: {
        titles: true,
        lessonLinks: { include: { lesson: { include: { titles: true } } }, orderBy: { order: 'asc' } },
        exams: {
          where: { status: 'ACTIVE', lessonId: null },
          select: { id: true, title: true, numQuestions: true, timerMinutes: true, passPercent: true },
        },
        _count: { select: { candidates: true } },
      },
    });
    res.json({
      success: true,
      data: courses.map((c) => ({
        id: c.id,
        code: c.code,
        category: c.category,
        title: pickLang(c.titles, lang, 'title') ?? c.code,
        summary: pickLang(c.titles, lang, 'summary') ?? '',
        lessons: lessonsOf(c.lessonLinks, lang),
        exams: c.exams,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Admin: /api/admin/courses
// ---------------------------------------------------------------------------
export const adminCoursesRouter = Router();
adminCoursesRouter.use(requireAdmin);

const titleSchema = z.object({
  lang: z.enum(['KI', 'EN', 'FR']),
  title: z.string().min(1).max(200),
  summary: z.string().max(2000).optional().nullable(),
});

const courseSchema = z.object({
  code: z.string().min(1).max(40).optional(),
  category: z.string().max(100).optional().nullable(),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
  order: z.number().int().optional(),
  priceRwf: z.number().int().min(0).max(100_000_000).optional().nullable(),
  sequentialUnlock: z.boolean().optional(),
  lessonPassPercent: z.number().min(0).max(100).optional(),
  lessonMaxTrials: z.number().int().min(1).max(20).optional(),
  titles: z.array(titleSchema).min(1).max(3).optional(),
});

const courseLessonsSchema = z.object({
  lessonIds: z.array(z.string().min(1)).max(200),
});

adminCoursesRouter.get('/', async (_req, res, next) => {
  try {
    const courses = await prisma.course.findMany({
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: {
        titles: true,
        _count: { select: { lessonLinks: true, exams: true, candidates: true } },
      },
    });
    res.json({
      success: true,
      data: courses.map((c) => ({
        id: c.id,
        code: c.code,
        category: c.category,
        status: c.status,
        order: c.order,
        titleEn: pickLang(c.titles, 'EN', 'title') ?? '',
        titleKi: pickLang(c.titles, 'KI', 'title') ?? '',
        titleFr: pickLang(c.titles, 'FR', 'title') ?? '',
        lessonCount: c._count.lessonLinks,
        examCount: c._count.exams,
        candidateCount: c._count.candidates,
        priceRwf: c.priceRwf,
        sequentialUnlock: c.sequentialUnlock,
        lessonPassPercent: c.lessonPassPercent,
        lessonMaxTrials: c.lessonMaxTrials,
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminCoursesRouter.get('/:id', async (req, res, next) => {
  try {
    const course = await prisma.course.findUnique({
      where: { id: req.params.id },
      include: {
        titles: true,
        lessonLinks: { orderBy: { order: 'asc' }, include: { lesson: { include: { titles: true } } } },
        exams: { where: { lessonId: null }, orderBy: { createdAt: 'asc' } },
        candidates: {
          orderBy: { lastName: 'asc' },
          select: { id: true, nationalId: true, firstName: true, lastName: true, photoPath: true, assignedExamId: true },
        },
      },
    });
    if (!course) throw new AppError(404, 'Course not found');
    res.json({ success: true, data: course });
  } catch (err) {
    next(err);
  }
});

adminCoursesRouter.post('/', validateBody((v) => courseSchema.parse(v)), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof courseSchema>;
    const base = slugify(body.code || body.titles?.find((t) => t.lang === 'EN')?.title || 'course');
    let code = base;
    for (let i = 2; await prisma.course.findUnique({ where: { code } }); i++) code = `${base}-${i}`;

    const course = await prisma.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          code,
          category: body.category ?? null,
          status: body.status ?? 'DRAFT',
          order: body.order ?? 0,
          priceRwf: body.priceRwf && body.priceRwf > 0 ? body.priceRwf : null,
          sequentialUnlock: body.sequentialUnlock ?? true,
          lessonPassPercent: body.lessonPassPercent ?? 80,
          lessonMaxTrials: body.lessonMaxTrials ?? 3,
        },
      });
      if (body.titles?.length) {
        await tx.courseTitle.createMany({
          data: body.titles.map((t) => ({
            courseId: created.id,
            lang: t.lang,
            title: t.title.trim(),
            summary: t.summary ?? null,
          })),
        });
      }
      return tx.course.findUnique({ where: { id: created.id }, include: { titles: true } });
    });
    res.status(201).json({ success: true, data: course });
  } catch (err) {
    next(err);
  }
});

adminCoursesRouter.put('/:id', validateBody((v) => courseSchema.partial().parse(v)), async (req, res, next) => {
  try {
    const body = req.body as Partial<z.infer<typeof courseSchema>>;
    const existing = await prisma.course.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!existing) throw new AppError(404, 'Course not found');

    let code: string | undefined;
    if (body.code !== undefined) {
      const next = slugify(body.code);
      if (next !== body.code.trim()) throw new AppError(400, 'Course code may only contain letters, numbers and dashes.');
      const clash = await prisma.course.findFirst({ where: { code: next, id: { not: req.params.id } }, select: { id: true } });
      if (clash) throw new AppError(400, `Course code "${next}" is already in use.`);
      code = next;
    }

    const course = await prisma.$transaction(async (tx) => {
      const data: Record<string, unknown> = {};
      if (code !== undefined) data.code = code;
      if (body.category !== undefined) data.category = body.category;
      if (body.status !== undefined) data.status = body.status;
      if (body.order !== undefined) data.order = body.order;
      if (body.priceRwf !== undefined) data.priceRwf = body.priceRwf && body.priceRwf > 0 ? body.priceRwf : null;
      if (body.sequentialUnlock !== undefined) data.sequentialUnlock = body.sequentialUnlock;
      if (body.lessonPassPercent !== undefined) data.lessonPassPercent = body.lessonPassPercent;
      if (body.lessonMaxTrials !== undefined) data.lessonMaxTrials = body.lessonMaxTrials;
      await tx.course.update({ where: { id: req.params.id }, data });
      if (body.titles) {
        await tx.courseTitle.deleteMany({ where: { courseId: req.params.id } });
        if (body.titles.length) {
          await tx.courseTitle.createMany({
            data: body.titles.map((t) => ({
              courseId: req.params.id,
              lang: t.lang,
              title: t.title.trim(),
              summary: t.summary ?? null,
            })),
          });
        }
      }
      return tx.course.findUnique({ where: { id: req.params.id }, include: { titles: true } });
    });
    res.json({ success: true, data: course });
  } catch (err) {
    next(err);
  }
});

// Replace the lesson set — the editor always sends the full ordered list.
adminCoursesRouter.put('/:id/lessons', validateBody((v) => courseLessonsSchema.parse(v)), async (req, res, next) => {
  try {
    const { lessonIds } = req.body as z.infer<typeof courseLessonsSchema>;
    const course = await prisma.course.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!course) throw new AppError(404, 'Course not found');

    const unique = [...new Set(lessonIds)];
    const found = await prisma.lesson.findMany({ where: { id: { in: unique } }, select: { id: true } });
    const known = new Set(found.map((l) => l.id));
    const missing = unique.filter((id) => !known.has(id));
    if (missing.length) throw new AppError(400, `Unknown lesson(s): ${missing.length}`);

    await prisma.$transaction(async (tx) => {
      await tx.courseLesson.deleteMany({ where: { courseId: req.params.id } });
      if (unique.length) {
        await tx.courseLesson.createMany({
          data: unique.map((lessonId, idx) => ({ courseId: req.params.id, lessonId, order: idx })),
        });
      }
    });

    const saved = await prisma.courseLesson.findMany({
      where: { courseId: req.params.id },
      orderBy: { order: 'asc' },
      include: { lesson: { include: { titles: true } } },
    });
    res.json({ success: true, data: lessonsOf(saved, 'EN') });
  } catch (err) {
    next(err);
  }
});

adminCoursesRouter.delete('/:id', async (req, res, next) => {
  try {
    const course = await prisma.course.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!course) throw new AppError(404, 'Course not found');
    // Exams and candidates are detached rather than deleted (SetNull FKs).
    await prisma.course.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default adminCoursesRouter;
