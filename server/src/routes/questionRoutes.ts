import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  assertOptionsRenderable,
  IMAGE_COLUMNS,
  IMAGE_COLUMN_SELECT,
  QUESTION_IMAGE_DIR,
  QUESTION_IMAGE_PREFIX,
  removeManagedImage,
  type ImageColumn,
} from '../lib/questionImages.js';

const router = Router();
router.use(requireAdmin);

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(QUESTION_IMAGE_DIR, { recursive: true });
    cb(null, QUESTION_IMAGE_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, `q-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  },
});

const uploadImage = multer({
  storage: imageStorage,
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!/image\/(jpeg|png|webp|jpg|gif)/.test(file.mimetype)) cb(new AppError(400, 'Only jpeg/png/webp/gif images allowed'));
    else cb(null, true);
  },
});

// The upload endpoint's `slot` form field maps onto which column to update.
const SLOT_TO_COLUMN: Record<string, ImageColumn> = {
  image: 'imagePath',
  A: 'optionImageA',
  B: 'optionImageB',
  C: 'optionImageC',
  D: 'optionImageD',
};

// Option text may be empty when the option carries an image instead — the
// cross-field check lives in assertOptionsRenderable() (lib/questionImages).
const contentSchema = z.object({
  lang: z.enum(['KI', 'EN', 'FR']),
  text: z.string().min(1),
  optionA: z.string(),
  optionB: z.string(),
  optionC: z.string(),
  optionD: z.string(),
});

const questionSchema = z.object({
  number: z.number().int().positive(),
  pattern: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  imagePath: z.string().optional().nullable(),
  optionImageA: z.string().optional().nullable(),
  optionImageB: z.string().optional().nullable(),
  optionImageC: z.string().optional().nullable(),
  optionImageD: z.string().optional().nullable(),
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

    const where: Record<string, unknown> = { customExamId: null }; // bank only — exam-owned questions are managed from their exam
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
      prisma.question.count({ where: { customExamId: null } }),
      prisma.question.count({ where: { customExamId: null, imagePath: { not: null } } }),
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
    assertOptionsRenderable(contents, rest as Record<ImageColumn, string | null>);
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
    // If any image column is being cleared/replaced through this PUT, drop the
    // old managed file (fresh uploads already unlink in POST /:id/image).
    const previous = await prisma.question.findUnique({
      where: { id: req.params.id },
      select: IMAGE_COLUMN_SELECT,
    });
    if (!previous) throw new AppError(404, 'Question not found');
    // Validate before any file is unlinked, so a rejected update leaves the
    // stored question (and its images) untouched.
    if (contents && Array.isArray(contents)) {
      // images in effect after this update = body override, else the stored value
      const images = Object.fromEntries(
        IMAGE_COLUMNS.map((col) => [col, col in rest ? (rest[col as ImageColumn] ?? null) : previous[col]])
      ) as Record<ImageColumn, string | null>;
      assertOptionsRenderable(contents, images);
    }
    for (const col of IMAGE_COLUMNS) {
      if (Object.prototype.hasOwnProperty.call(rest, col) && rest[col as keyof typeof rest] !== previous[col]) {
        removeManagedImage(previous[col]);
      }
    }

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
    const existing = await prisma.question.findUnique({
      where: { id: req.params.id },
      select: IMAGE_COLUMN_SELECT,
    });
    if (!existing) throw new AppError(404, 'Question not found');
    await prisma.$transaction(async (tx) => {
      await tx.examAnswer.deleteMany({ where: { questionId: req.params.id } });
      await tx.examQuestion.deleteMany({ where: { questionId: req.params.id } });
      await (tx as any).lessonQuizItem?.deleteMany?.({ where: { questionId: req.params.id } });
      await (tx as any).lessonExamQuestion?.deleteMany?.({ where: { questionId: req.params.id } });
      await tx.questionContent.deleteMany({ where: { questionId: req.params.id } });
      await tx.question.delete({ where: { id: req.params.id } });
    });
    IMAGE_COLUMNS.forEach((col) => removeManagedImage(existing[col]));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Replace (or set) an image on the question: `slot` = image | A | B | C | D.
// Returns which column was written and its new path for the follow-up PUT.
router.post('/:id/image', uploadImage.single('image'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError(400, 'No file uploaded');
    const column = SLOT_TO_COLUMN[String(req.body.slot || 'image')];
    if (!column) throw new AppError(400, 'Invalid image slot');
    const previous = await prisma.question.findUnique({
      where: { id: req.params.id },
      select: IMAGE_COLUMN_SELECT,
    });
    if (!previous) throw new AppError(404, 'Question not found');

    const imagePath = `${QUESTION_IMAGE_PREFIX}${req.file.filename}`;
    await prisma.question.update({ where: { id: req.params.id }, data: { [column]: imagePath } as Record<string, string> });
    removeManagedImage(previous[column]);
    res.json({ success: true, data: { field: column, imagePath } });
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