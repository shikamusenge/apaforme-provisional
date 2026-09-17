import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(requireAdmin);

const contentSchema = z.object({
  lang: z.enum(['KI', 'EN', 'FR']),
  text: z.string().min(1),
  optionA: z.string().min(1),
  optionB: z.string().min(1),
  optionC: z.string().min(1),
  optionD: z.string().min(1),
});

const questionSchema = z.object({
  number: z.number().int().positive(),
  pattern: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  imagePath: z.string().optional().nullable(),
  correctLetter: z.enum(['A', 'B', 'C', 'D']),
  contents: z.array(contentSchema).min(1).max(3),
});

// Same shape but the answer may be cleared (questions imported from the PDF
// can legitimately have no correct letter until the admin fills it in).
const questionUpdateSchema = questionSchema.partial().extend({
  correctLetter: z.enum(['A', 'B', 'C', 'D']).nullable().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const lang = (String(req.query.lang || 'EN').toUpperCase()) as 'EN' | 'FR' | 'KI';
    const page = Math.max(1, Number(req.query.page) || 1);
    const perPage = Math.min(200, Math.max(1, Number(req.query.perPage) || 50));
    const onlyWithImage = req.query.withImage === 'true';

    const where: Record<string, unknown> = {};
    if (onlyWithImage) where.imagePath = { not: null };
    if (search) {
      const matching = await prisma.questionContent.findMany({
        where: { lang: lang as never, text: { contains: search } },
        select: { questionId: true },
        take: 200,
      });
      const numeric = Number(search);
      where.OR = [
        { id: { in: matching.map((m) => m.questionId) } },
        ...(Number.isInteger(numeric) ? [{ number: numeric }] : []),
      ];
    }

    const [total, questions] = await Promise.all([
      prisma.question.count({ where }),
      prisma.question.findMany({
        where,
        orderBy: { number: 'asc' },
        skip: (page - 1) * perPage,
        take: perPage,
        include: { contents: true },
      }),
    ]);

    res.json({ success: true, data: questions, total, page, perPage });
  } catch (err) {
    next(err);
  }
});

router.get('/counts', async (_req, res, next) => {
  try {
    const [total, withImage] = await Promise.all([
      prisma.question.count(),
      prisma.question.count({ where: { imagePath: { not: null } } }),
    ]);
    res.json({ success: true, data: { total, withImage, withoutImage: total - withImage } });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const question = await prisma.question.findUnique({
      where: { id: req.params.id },
      include: { contents: true },
    });
    if (!question) throw new AppError(404, 'Question not found');
    res.json({ success: true, data: question });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody((v) => questionSchema.parse(v)), async (req, res, next) => {
  try {
    const { contents, ...rest } = req.body;
    const question = await prisma.question.create({
      data: {
        ...rest,
        contents: { create: contents },
      },
      include: { contents: true },
    });
    res.status(201).json({ success: true, data: question });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody((v) => questionUpdateSchema.parse(v)), async (req, res, next) => {
  try {
    const { contents, ...rest } = req.body as Partial<z.infer<typeof questionUpdateSchema>>;
    const question = await prisma.$transaction(async (tx) => {
      await tx.question.update({ where: { id: req.params.id }, data: rest as Record<string, unknown> });
      if (contents && Array.isArray(contents)) {
        await tx.questionContent.deleteMany({ where: { questionId: req.params.id } });
        await tx.questionContent.createMany({
          data: contents.map((c) => ({
            lang: c.lang,
            text: c.text,
            optionA: c.optionA,
            optionB: c.optionB,
            optionC: c.optionC,
            optionD: c.optionD,
            questionId: req.params.id,
          })),
        });
      }
      return tx.question.findUnique({ where: { id: req.params.id }, include: { contents: true } });
    });
    res.json({ success: true, data: question });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await prisma.question.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

const importSchema = z.object({
  questions: z.array(questionSchema).min(1).max(2000),
});

/**
 * Bulk-import questions. `number` is upserted so re-importing the same PDF
 * updates existing rows instead of creating duplicates.
 */
router.post('/import', validateBody((v) => importSchema.parse(v)), async (req, res, next) => {
  try {
    const { questions } = req.body;
    let created = 0;
    let updated = 0;

    for (const q of questions) {
      const { contents, ...rest } = q;
      const existing = await prisma.question.findUnique({ where: { number: q.number } });

      if (existing) {
        await prisma.$transaction(async (tx) => {
          await tx.question.update({ where: { id: existing.id }, data: rest });
          for (const c of contents) {
            await tx.questionContent.upsert({
              where: { questionId_lang: { questionId: existing.id, lang: c.lang as never } },
              update: c,
              create: { ...c, questionId: existing.id },
            });
          }
        });
        updated++;
      } else {
        await prisma.question.create({
          data: { ...rest, contents: { create: contents } },
        });
        created++;
      }
    }

    res.json({ success: true, created, updated, total: questions.length });
  } catch (err) {
    next(err);
  }
});

export default router;