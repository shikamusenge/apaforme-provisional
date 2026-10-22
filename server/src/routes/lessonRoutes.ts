import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { buildQuestionPayloads } from '../lib/questionPayload.js';
import { ensureBlockSlides, ensureDeckSlides, type DeckDto } from '../lib/lessonSlides.js';

const LANGS = ['KI', 'EN', 'FR'] as const;
type Lang = (typeof LANGS)[number];

// Lesson assets uploaded from the admin editor live under /uploads/lessons/.
const ASSET_PREFIX = '/uploads/lessons/';
const ASSET_DIR = path.join(process.cwd(), 'uploads', 'lessons');

const IMAGE_TYPES = /^image\/(jpeg|png|webp|gif|svg\+xml)$/;
const VIDEO_TYPES = /^video\/(mp4|webm|ogg|quicktime|x-m4v)$/;
const PRS_TYPES = /^(application\/vnd\.ms-powerpoint|application\/vnd\.openxmlformats-officedocument\.presentationml\.presentation|application\/octet-stream)$/;

const PRS_EXT = /\.(ppt|pptx)$/i;

const uploadAsset = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(ASSET_DIR, { recursive: true });
      cb(null, ASSET_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = (path.extname(file.originalname) || '.bin').toLowerCase().slice(0, 8);
      const kind = VIDEO_TYPES.test(file.mimetype) ? 'v' : PRS_TYPES.test(file.mimetype) || PRS_EXT.test(file.originalname) ? 'p' : 'i';
      cb(null, `l-${kind}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 200 * 1024 * 1024 }, // videos can be large
  fileFilter: (_req, file, cb) => {
    const isPpt = PRS_TYPES.test(file.mimetype) || PRS_EXT.test(file.originalname);
    if (IMAGE_TYPES.test(file.mimetype) || VIDEO_TYPES.test(file.mimetype) || isPpt) cb(null, true);
    else cb(new AppError(400, 'Only images (jpeg/png/webp/gif/svg), videos (mp4/webm/ogg/mov) or PowerPoint files (.ppt/.pptx) are allowed'));
  },
});

/** Delete an asset we uploaded. Anything outside /uploads/lessons is left alone. */
function removeManagedAsset(p?: string | null): void {
  if (!p || !p.startsWith(ASSET_PREFIX)) return;
  const abs = path.join(process.cwd(), p.replace(/^\//, ''));
  fs.unlink(abs, () => {
    /* best-effort */
  });
}

function parseLang(raw: unknown): Lang {
  const v = String(raw || 'EN').toUpperCase();
  return (LANGS as readonly string[]).includes(v) ? (v as Lang) : 'EN';
}

/** Resolve a per-language field with fallback KI -> FR -> EN (and back). */
function pickLang<R extends { lang: string }, K extends keyof R>(rows: R[], lang: Lang, field: K): R[K] | undefined {
  const byLang = new Map<Lang, R>(rows.map((r) => [String(r.lang).toUpperCase() as Lang, r]));
  for (const l of [lang, ...LANGS]) {
    const value = byLang.get(l)?.[field];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return undefined;
}

/** The whole-lesson deck for the requested language, with the usual language fallback. */
export function pickDeck(
  decks: { lang: string; path: string; pdfPath: string | null }[],
  lang: Lang,
): DeckDto | null {
  const byLang = new Map(decks.map((d) => [String(d.lang).toUpperCase() as Lang, d]));
  for (const l of [lang, ...LANGS]) {
    const d = byLang.get(l);
    if (d) return { lang: d.lang, path: d.path, pdfPath: d.pdfPath };
  }
  return null;
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 60) || 'lesson'
  );
}

type ImageRow = { id: string; path: string; captions: { lang: string; caption: string | null }[] };

/**
 * Block illustrations as the API returns them: the multi-image rows with a caption in the
 * requested language. A legacy single `imagePath` (no rows yet) is folded in as one caption-less
 * image so every client can render `images` uniformly.
 */
export function blockImagesDto(
  b: { id: string; imagePath: string | null; images: ImageRow[] },
  lang: Lang,
): { id: string; path: string; caption: string | null }[] {
  if (b.images.length) {
    return b.images.map((img) => ({
      id: img.id,
      path: img.path,
      caption: pickLang(img.captions, lang, 'caption') ?? null,
    }));
  }
  return b.imagePath ? [{ id: b.id, path: b.imagePath, caption: null }] : [];
}

// ---------------------------------------------------------------------------
// Public: /api/lessons — published lessons that belong to a free course only.
// Lessons inside a paid course stay private (students reach them via the portal).
// ---------------------------------------------------------------------------
export const lessonsRouter = Router();

const freePublishedLesson: Prisma.LessonWhereInput = {
  status: 'PUBLISHED',
  courses: {
    some: {
      course: { status: 'PUBLISHED', OR: [{ priceRwf: null }, { priceRwf: 0 }] },
    },
  },
};

lessonsRouter.get('/', async (req, res, next) => {
  try {
    const lang = parseLang(req.query.lang);
    const lessons = await prisma.lesson.findMany({
      where: freePublishedLesson,
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: {
        titles: true,
        _count: { select: { blocks: true, quizItems: true } },
      },
    });
    res.json({
      success: true,
      data: lessons.map((l) => ({
        id: l.id,
        slug: l.slug,
        category: l.category,
        coverPath: l.coverPath,
        title: pickLang(l.titles, lang, 'title') ?? l.slug,
        summary: pickLang(l.titles, lang, 'summary') ?? '',
        blockCount: l._count.blocks,
        quizCount: l._count.quizItems,
      })),
    });
  } catch (err) {
    next(err);
  }
});

/** A PUBLISHED lesson that is public material: it sits in a free, published course. */
async function publicLessonBySlug(slug: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { slug },
    select: { id: true, status: true, courses: { select: { course: { select: { status: true, priceRwf: true } } } } },
  });
  if (!lesson || lesson.status !== 'PUBLISHED') throw new AppError(404, 'Lesson not found');
  const isPublic = lesson.courses.some(
    (c) => c.course.status === 'PUBLISHED' && (c.course.priceRwf === null || c.course.priceRwf === 0),
  );
  if (!isPublic) throw new AppError(404, 'Lesson not found');
  return lesson;
}

lessonsRouter.get('/:slug', async (req, res, next) => {
  try {
    const lang = parseLang(req.query.lang);
    const lesson = await prisma.lesson.findUnique({
      where: { slug: req.params.slug },
      include: {
        titles: true,
        decks: { select: { lang: true, path: true, pdfPath: true } },
        blocks: {
          orderBy: { order: 'asc' },
          include: { contents: true, images: { orderBy: { order: 'asc' }, include: { captions: true } } },
        },
        quizItems: { orderBy: { order: 'asc' }, select: { questionId: true } },
      },
    });
    if (!lesson) throw new AppError(404, 'Lesson not found');
    await publicLessonBySlug(req.params.slug);

    const questions = await buildQuestionPayloads(lesson.quizItems.map((q) => q.questionId));

    res.json({
      success: true,
      data: {
        id: lesson.id,
        slug: lesson.slug,
        category: lesson.category,
        coverPath: lesson.coverPath,
        title: pickLang(lesson.titles, lang, 'title') ?? lesson.slug,
        summary: pickLang(lesson.titles, lang, 'summary') ?? '',
        // the whole-lesson deck for this language (fallback KI -> EN -> FR)
        deck: pickDeck(lesson.decks, lang),
        blocks: lesson.blocks.map((b) => ({
          id: b.id,
          order: b.order,
          imagePath: b.imagePath,
          videoPath: b.videoPath,
          presentationPath: b.presentationPath,
          presentationPdfPath: b.presentationPdfPath,
          images: blockImagesDto(b, lang),
          heading: pickLang(b.contents, lang, 'heading') ?? '',
          body: pickLang(b.contents, lang, 'body') ?? '',
          videoUrl: pickLang(b.contents, lang, 'videoUrl') ?? null,
        })),
        // instant-feedback practice: the key travels with the question
        quiz: questions,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Convert (once) and return the slide deck of one block so the reader can
// preview it inline instead of downloading the .ppt file.
lessonsRouter.get('/:slug/blocks/:blockId/slides', async (req, res, next) => {
  try {
    const lesson = await publicLessonBySlug(req.params.slug);
    res.json({ success: true, data: await ensureBlockSlides(lesson.id, req.params.blockId) });
  } catch (err) {
    next(err);
  }
});

// Same, for the whole-lesson deck of one language (?lang=KI|EN|FR).
lessonsRouter.get('/:slug/deck/slides', async (req, res, next) => {
  try {
    const lesson = await publicLessonBySlug(req.params.slug);
    res.json({ success: true, data: await ensureDeckSlides(lesson.id, parseLang(req.query.lang)) });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Admin: /api/admin/lessons
// ---------------------------------------------------------------------------
export const adminLessonsRouter = Router();
adminLessonsRouter.use(requireAdmin);

const titleSchema = z.object({
  lang: z.enum(['KI', 'EN', 'FR']),
  title: z.string().min(1).max(200),
  summary: z.string().max(2000).optional().nullable(),
});

const lessonSchema = z.object({
  slug: z.string().min(1).max(80).optional(),
  category: z.string().max(100).optional().nullable(),
  coverPath: z.string().max(500).optional().nullable(),
  order: z.number().int().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
  titles: z.array(titleSchema).max(3).optional(),
});

const blockContentSchema = z.object({
  lang: z.enum(['KI', 'EN', 'FR']),
  heading: z.string().max(300).optional().nullable(),
  body: z.string().max(20000).optional().nullable(),
  videoUrl: z.string().max(1000).optional().nullable(),
});

const blockImageSchema = z.object({
  id: z.string().optional(),
  path: z.string().min(1).max(500),
  captions: z
    .array(z.object({ lang: z.enum(['KI', 'EN', 'FR']), caption: z.string().max(500).optional().nullable() }))
    .max(3)
    .optional(),
});

const blocksSchema = z.object({
  blocks: z
    .array(
      z.object({
        id: z.string().optional(),
        order: z.number().int().optional(),
        imagePath: z.string().max(500).optional().nullable(),
        videoPath: z.string().max(500).optional().nullable(),
        images: z.array(blockImageSchema).max(12).optional(),
        contents: z.array(blockContentSchema).min(1).max(3),
      }),
    )
    .max(60),
});

const quizSchema = z.object({
  items: z.array(z.object({ questionId: z.string().min(1), order: z.number().int().optional() })).max(200),
});

adminLessonsRouter.get('/', async (_req, res, next) => {
  try {
    const lessons = await prisma.lesson.findMany({
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: {
        titles: true,
        blocks: { orderBy: { order: 'asc' }, include: { contents: true } },
        quizItems: { orderBy: { order: 'asc' }, select: { questionId: true } },
        exam: {
          select: {
            id: true,
            title: true,
            timerMinutes: true,
            passPercent: true,
            numQuestions: true,
            shuffleQuestions: true,
            shuffleOptions: true,
            status: true,
          },
        },
      },
    });
    res.json({
      success: true,
      data: lessons.map((l) => ({
        id: l.id,
        slug: l.slug,
        category: l.category,
        coverPath: l.coverPath,
        order: l.order,
        status: l.status,
        titleEn: pickLang(l.titles, 'EN', 'title') ?? '',
        titleKi: pickLang(l.titles, 'KI', 'title') ?? '',
        titleFr: pickLang(l.titles, 'FR', 'title') ?? '',
        blockCount: l.blocks.length,
        quizCount: l.quizItems.length,
        exam: l.exam,
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminLessonsRouter.get('/:id', async (req, res, next) => {
  try {
    const lesson = await prisma.lesson.findUnique({
      where: { id: req.params.id },
      include: {
        titles: true,
        decks: { select: { lang: true, path: true, pdfPath: true } },
        blocks: {
          orderBy: { order: 'asc' },
          include: { contents: true, images: { orderBy: { order: 'asc' }, include: { captions: true } } },
        },
        quizItems: { orderBy: { order: 'asc' }, select: { questionId: true } },
        exam: {
          include: { questions: { orderBy: { order: 'asc' }, select: { questionId: true, order: true } } },
        },
      },
    });
    if (!lesson) throw new AppError(404, 'Lesson not found');
    res.json({ success: true, data: lesson });
  } catch (err) {
    next(err);
  }
});

adminLessonsRouter.post('/', validateBody((v) => lessonSchema.parse(v)), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof lessonSchema>;
    const base = body.slug?.trim() || slugify(body.titles?.find((t) => t.lang === 'EN')?.title || 'lesson');
    let slug = base;
    for (let i = 2; await prisma.lesson.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;

    const lesson = await prisma.$transaction(async (tx) => {
      const created = await tx.lesson.create({
        data: {
          slug,
          category: body.category ?? null,
          coverPath: body.coverPath ?? null,
          order: body.order ?? 0,
          status: body.status ?? 'DRAFT',
        },
      });
      if (body.titles?.length) {
        await tx.lessonTitle.createMany({
          data: body.titles.map((t) => ({
            lessonId: created.id,
            lang: t.lang,
            title: t.title.trim(),
            summary: t.summary ?? null,
          })),
        });
      }
      return tx.lesson.findUnique({ where: { id: created.id }, include: { titles: true } });
    });
    res.status(201).json({ success: true, data: lesson });
  } catch (err) {
    next(err);
  }
});

adminLessonsRouter.put('/:id', validateBody((v) => lessonSchema.partial().parse(v)), async (req, res, next) => {
  try {
    const body = req.body as Partial<z.infer<typeof lessonSchema>>;
    const previous = await prisma.lesson.findUnique({ where: { id: req.params.id }, select: { coverPath: true } });
    if (!previous) throw new AppError(404, 'Lesson not found');

    const lesson = await prisma.$transaction(async (tx) => {
      const data: Record<string, unknown> = {};
      if (body.slug !== undefined) data.slug = body.slug.trim();
      if (body.category !== undefined) data.category = body.category;
      if (body.coverPath !== undefined) data.coverPath = body.coverPath;
      if (body.order !== undefined) data.order = body.order;
      if (body.status !== undefined) data.status = body.status;
      await tx.lesson.update({ where: { id: req.params.id }, data });
      if (body.titles) {
        await tx.lessonTitle.deleteMany({ where: { lessonId: req.params.id } });
        if (body.titles.length) {
          await tx.lessonTitle.createMany({
            data: body.titles.map((t) => ({
              lessonId: req.params.id,
              lang: t.lang,
              title: t.title.trim(),
              summary: t.summary ?? null,
            })),
          });
        }
      }
      return tx.lesson.findUnique({
        where: { id: req.params.id },
        include: {
          titles: true,
          blocks: {
            orderBy: { order: 'asc' },
            include: { contents: true, images: { orderBy: { order: 'asc' }, include: { captions: true } } },
          },
        },
      });
    });
    if (body.coverPath !== undefined && body.coverPath !== previous.coverPath) removeManagedAsset(previous.coverPath);
    res.json({ success: true, data: lesson });
  } catch (err) {
    next(err);
  }
});

// Replace the whole block list — the editor always sends all of them.
adminLessonsRouter.put('/:id/blocks', validateBody((v) => blocksSchema.parse(v)), async (req, res, next) => {
  try {
    const { blocks } = req.body as z.infer<typeof blocksSchema>;
    const lesson = await prisma.lesson.findUnique({
      where: { id: req.params.id },
      include: { blocks: { include: { images: true } } },
    });
    if (!lesson) throw new AppError(404, 'Lesson not found');

    const keptIds = new Set(blocks.map((b) => b.id).filter((x): x is string => Boolean(x)));
    const dropped = lesson.blocks.filter((b) => !keptIds.has(b.id));

    // every managed asset referenced before the save, so we can diff afterwards
    const beforeAssets = new Set<string>();
    if (lesson.coverPath?.startsWith(ASSET_PREFIX)) beforeAssets.add(lesson.coverPath);
    for (const b of lesson.blocks) {
      if (b.imagePath?.startsWith(ASSET_PREFIX)) beforeAssets.add(b.imagePath);
      if (b.videoPath?.startsWith(ASSET_PREFIX)) beforeAssets.add(b.videoPath);
      if (b.presentationPath?.startsWith(ASSET_PREFIX)) beforeAssets.add(b.presentationPath);
      if (b.presentationPdfPath?.startsWith(ASSET_PREFIX)) beforeAssets.add(b.presentationPdfPath);
      for (const img of b.images) if (img.path.startsWith(ASSET_PREFIX)) beforeAssets.add(img.path);
    }

    await prisma.$transaction(async (tx) => {
      // ids that are gone are removed by cascade when we delete stale rows
      await tx.lessonBlock.deleteMany({ where: { id: { in: dropped.map((b) => b.id) } } });
      for (const [i, b] of blocks.entries()) {
        const contentData = b.contents.map((c) => ({
          lang: c.lang,
          heading: c.heading ?? null,
          body: c.body ?? null,
          videoUrl: c.videoUrl ?? null,
        }));
        const imageData = (b.images ?? []).map((img, j) => ({
          order: j,
          path: img.path,
          captions: (img.captions ?? [])
            .filter((c) => c.caption?.trim())
            .map((c) => ({ lang: c.lang, caption: c.caption!.trim() })),
        }));
        if (b.id && keptIds.has(b.id)) {
          const blockId = b.id;
          await tx.lessonBlock.update({
            where: { id: blockId },
            // the legacy single imagePath is migrated into the images list (the editor seeds it there)
            data: { order: b.order ?? i, imagePath: null, videoPath: b.videoPath ?? null },
          });
          await tx.lessonBlockContent.deleteMany({ where: { blockId } });
          await tx.lessonBlockContent.createMany({ data: contentData.map((c) => ({ ...c, blockId })) });
          await tx.lessonBlockImage.deleteMany({ where: { blockId } });
          for (const img of imageData) {
            await tx.lessonBlockImage.create({
              data: { blockId, order: img.order, path: img.path, captions: { create: img.captions } },
            });
          }
        } else {
          const created = await tx.lessonBlock.create({
            data: {
              lessonId: req.params.id,
              order: b.order ?? i,
              imagePath: null,
              videoPath: b.videoPath ?? null,
              contents: { create: contentData },
              images: {
                create: imageData.map((img) => ({
                  order: img.order,
                  path: img.path,
                  captions: { create: img.captions },
                })),
              },
            },
          });
          if (b.id) keptIds.add(created.id); // client may pass a temp id
        }
      }
    });

    // best-effort cleanup of media that is no longer referenced
    const after = await prisma.lessonBlock.findMany({
      where: { lessonId: req.params.id },
      include: { images: true },
    });
    const liveAssets = new Set<string>();
    if (lesson.coverPath?.startsWith(ASSET_PREFIX)) liveAssets.add(lesson.coverPath);
    for (const b of after) {
      if (b.imagePath?.startsWith(ASSET_PREFIX)) liveAssets.add(b.imagePath);
      if (b.videoPath?.startsWith(ASSET_PREFIX)) liveAssets.add(b.videoPath);
      if (b.presentationPath?.startsWith(ASSET_PREFIX)) liveAssets.add(b.presentationPath);
      if (b.presentationPdfPath?.startsWith(ASSET_PREFIX)) liveAssets.add(b.presentationPdfPath);
      for (const img of b.images) if (img.path.startsWith(ASSET_PREFIX)) liveAssets.add(img.path);
    }
    for (const p of beforeAssets) if (!liveAssets.has(p)) removeManagedAsset(p);

    const saved = await prisma.lessonBlock.findMany({
      where: { lessonId: req.params.id },
      orderBy: { order: 'asc' },
      include: { contents: true, images: { orderBy: { order: 'asc' }, include: { captions: true } } },
    });
    res.json({ success: true, data: saved });
  } catch (err) {
    next(err);
  }
});

// Practice quiz: questions picked straight from the bank.
adminLessonsRouter.put('/:id/quiz', validateBody((v) => quizSchema.parse(v)), async (req, res, next) => {
  try {
    const { items } = req.body as z.infer<typeof quizSchema>;
    const lesson = await prisma.lesson.findUnique({ where: { id: req.params.id } });
    if (!lesson) throw new AppError(404, 'Lesson not found');

    const unique = [...new Map(items.map((i) => [i.questionId, i])).values()];
    const found = await prisma.question.findMany({ where: { id: { in: unique.map((i) => i.questionId) } }, select: { id: true } });
    const known = new Set(found.map((q) => q.id));
    const missing = unique.filter((i) => !known.has(i.questionId));
    if (missing.length) throw new AppError(400, `Unknown question(s): ${missing.length}`);

    await prisma.$transaction(async (tx) => {
      await tx.lessonQuizItem.deleteMany({ where: { lessonId: req.params.id } });
      if (unique.length) {
        await tx.lessonQuizItem.createMany({
          data: unique.map((i, idx) => ({
            lessonId: req.params.id,
            questionId: i.questionId,
            order: i.order ?? idx,
          })),
        });
      }
    });
    const saved = await prisma.lessonQuizItem.findMany({ where: { lessonId: req.params.id }, orderBy: { order: 'asc' } });
    res.json({ success: true, data: saved });
  } catch (err) {
    next(err);
  }
});

// The graded, timed exam a student must pass before the next lesson opens.
// One exam per lesson; the course's lessonPassPercent seeds the pass mark.
const lessonExamSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  timerMinutes: z.number().int().min(1).max(600).optional(),
  passPercent: z.number().min(1).max(100).optional(),
  numQuestions: z.number().int().min(1).max(200).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']).optional(),
  questionIds: z.array(z.string().min(1)).max(200).optional(),
});

adminLessonsRouter.put('/:id/exam', validateBody((v) => lessonExamSchema.parse(v)), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof lessonExamSchema>;
    const lesson = await prisma.lesson.findUnique({
      where: { id: req.params.id },
      include: { titles: true, exam: true, courses: { select: { course: { select: { lessonPassPercent: true } } } } },
    });
    if (!lesson) throw new AppError(404, 'Lesson not found');

    let questionIds: string[] | undefined;
    if (body.questionIds) {
      const unique = [...new Set(body.questionIds)];
      const found = await prisma.question.findMany({ where: { id: { in: unique } }, select: { id: true } });
      const known = new Set(found.map((q) => q.id));
      const missing = unique.filter((id) => !known.has(id));
      if (missing.length) throw new AppError(400, `Unknown question(s): ${missing.length}`);
      questionIds = unique;
    }

    const defaultPass = lesson.courses[0]?.course.lessonPassPercent ?? 80;
    const defaultTitle = `${pickLang(lesson.titles, 'EN', 'title') ?? lesson.slug} — Exam`;

    const exam = await prisma.$transaction(async (tx) => {
      const base = {
        title: body.title?.trim() || lesson.exam?.title || defaultTitle,
        description: body.description !== undefined ? body.description : lesson.exam?.description ?? null,
        timerMinutes: body.timerMinutes ?? lesson.exam?.timerMinutes ?? 30,
        passPercent: body.passPercent ?? lesson.exam?.passPercent ?? defaultPass,
        numQuestions: body.numQuestions ?? lesson.exam?.numQuestions ?? (questionIds?.length || 10),
        shuffleQuestions: body.shuffleQuestions ?? lesson.exam?.shuffleQuestions ?? true,
        shuffleOptions: body.shuffleOptions ?? lesson.exam?.shuffleOptions ?? true,
        status: body.status ?? lesson.exam?.status ?? 'ACTIVE',
      };

      let saved;
      if (lesson.exam) {
        saved = await tx.exam.update({ where: { id: lesson.exam.id }, data: base });
      } else {
        saved = await tx.exam.create({
          data: { ...base, lessonId: lesson.id, courseId: null, isFinal: false, priceRwf: null },
        });
      }

      if (questionIds) {
        await tx.examQuestion.deleteMany({ where: { examId: saved.id } });
        if (questionIds.length) {
          await tx.examQuestion.createMany({
            data: questionIds.map((questionId, order) => ({ examId: saved.id, questionId, order })),
          });
        }
      }
      return tx.exam.findUnique({
        where: { id: saved.id },
        include: { questions: { orderBy: { order: 'asc' }, select: { questionId: true, order: true } } },
      });
    });

    res.json({ success: true, data: exam });
  } catch (err) {
    next(err);
  }
});

adminLessonsRouter.delete('/:id/exam', async (req, res, next) => {
  try {
    const exam = await prisma.exam.findUnique({ where: { lessonId: req.params.id }, select: { id: true } });
    if (!exam) {
      res.json({ success: true });
      return;
    }
    await prisma.exam.delete({ where: { id: exam.id } });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Upload an image or video once; the returned path is attached to a cover or block.
adminLessonsRouter.post('/asset', uploadAsset.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError(400, 'No file uploaded');
    res.status(201).json({
      success: true,
      data: { path: `${ASSET_PREFIX}${req.file.filename}`, kind: VIDEO_TYPES.test(req.file.mimetype) ? 'video' : 'image' },
    });
  } catch (err) {
    next(err);
  }
});

// Attach a PowerPoint file to a block; the server also renders it to a PDF for
// in-browser reading (the PDF path is returned alongside the .ppt path).
adminLessonsRouter.post(
  '/:id/blocks/:blockId/presentation',
  uploadAsset.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) throw new AppError(400, 'No file uploaded');
      const block = await prisma.lessonBlock.findFirst({ where: { id: req.params.blockId, lessonId: req.params.id } });
      if (!block) throw new AppError(404, 'Block not found');

      const pptUrl = `${ASSET_PREFIX}${req.file.filename}`;
      if (block.presentationPath?.startsWith(ASSET_PREFIX)) removeManagedAsset(block.presentationPath);
      if (block.presentationPdfPath?.startsWith(ASSET_PREFIX)) removeManagedAsset(block.presentationPdfPath);

      const abs = path.join(process.cwd(), pptUrl.replace(/^\//, ''));
      try {
        const { convertPresentationToPdf } = await import('../lib/slides.js');
        const pdfAbs = await convertPresentationToPdf(abs);
        const pdfUrl = pdfAbs
          ? `${ASSET_PREFIX}${path.basename(pdfAbs)}`
          : null;
        const saved = await prisma.lessonBlock.update({
          where: { id: block.id },
          data: { presentationPath: pptUrl, presentationPdfPath: pdfUrl },
          select: { id: true, presentationPath: true, presentationPdfPath: true },
        });
        res.status(201).json({ success: true, data: saved });
      } catch (err) {
        removeManagedAsset(pptUrl);
        next(err);
      }
    } catch (err) {
      next(err);
    }
  },
);

adminLessonsRouter.delete('/:id/blocks/:blockId/presentation', async (req, res, next) => {
  try {
    const block = await prisma.lessonBlock.findFirst({ where: { id: req.params.blockId, lessonId: req.params.id } });
    if (!block) throw new AppError(404, 'Block not found');
    removeManagedAsset(block.presentationPath);
    removeManagedAsset(block.presentationPdfPath);
    await prisma.lessonBlock.update({
      where: { id: block.id },
      data: { presentationPath: null, presentationPdfPath: null },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// The whole-lesson deck, uploaded per language. Replaces any previous deck of
// that language; converting to PDF here gives an inline preview in the reader.
adminLessonsRouter.post('/:id/deck', uploadAsset.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError(400, 'No file uploaded');
    const lesson = await prisma.lesson.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!lesson) {
      removeManagedAsset(`${ASSET_PREFIX}${req.file.filename}`);
      throw new AppError(404, 'Lesson not found');
    }

    const lang = parseLang(req.body.lang);
    const pptUrl = `${ASSET_PREFIX}${req.file.filename}`;
    const previous = await prisma.lessonDeck.findUnique({
      where: { lessonId_lang: { lessonId: req.params.id, lang } },
    });
    if (previous) {
      removeManagedAsset(previous.path);
      removeManagedAsset(previous.pdfPath);
    }

    const abs = path.join(process.cwd(), pptUrl.replace(/^\//, ''));
    try {
      const { convertPresentationToPdf } = await import('../lib/slides.js');
      const pdfAbs = await convertPresentationToPdf(abs);
      const pdfUrl = pdfAbs ? `${ASSET_PREFIX}${path.basename(pdfAbs)}` : null;
      const deck = await prisma.lessonDeck.upsert({
        where: { lessonId_lang: { lessonId: req.params.id, lang } },
        create: { lessonId: req.params.id, lang, path: pptUrl, pdfPath: pdfUrl },
        update: { path: pptUrl, pdfPath: pdfUrl },
      });
      res.status(201).json({ success: true, data: deck });
    } catch (err) {
      removeManagedAsset(pptUrl);
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

adminLessonsRouter.delete('/:id/deck/:lang', async (req, res, next) => {
  try {
    const lang = parseLang(req.params.lang);
    const deck = await prisma.lessonDeck.findUnique({
      where: { lessonId_lang: { lessonId: req.params.id, lang } },
    });
    if (!deck) {
      res.json({ success: true });
      return;
    }
    removeManagedAsset(deck.path);
    removeManagedAsset(deck.pdfPath);
    await prisma.lessonDeck.delete({ where: { id: deck.id } });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

adminLessonsRouter.delete('/:id', async (req, res, next) => {
  try {
    const lesson = await prisma.lesson.findUnique({
      where: { id: req.params.id },
      include: { blocks: { include: { images: true } }, decks: true },
    });
    if (!lesson) throw new AppError(404, 'Lesson not found');
    await prisma.lesson.delete({ where: { id: req.params.id } }); // cascade: titles, blocks, contents, images, quiz, decks
    removeManagedAsset(lesson.coverPath);
    for (const d of lesson.decks) {
      removeManagedAsset(d.path);
      removeManagedAsset(d.pdfPath);
    }
    for (const b of lesson.blocks) {
      removeManagedAsset(b.imagePath);
      removeManagedAsset(b.videoPath);
      removeManagedAsset(b.presentationPath);
      removeManagedAsset(b.presentationPdfPath);
      for (const img of b.images) removeManagedAsset(img.path);
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});