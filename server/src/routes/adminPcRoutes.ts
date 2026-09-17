import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(requireAdmin);

const pcSchema = z.object({
  code: z.string().min(1).max(64),
  name: z.string().max(100).optional().nullable(),
});
type PcInput = z.infer<typeof pcSchema>;

const bulkSchema = z.object({
  codes: z.array(z.string().min(1)).min(1).max(500),
});
type BulkInput = z.infer<typeof bulkSchema>;

router.get('/', async (_req, res, next) => {
  try {
    const pcs = await prisma.pc.findMany({
      orderBy: { code: 'asc' },
      include: { candidate: { select: { id: true, firstName: true, lastName: true, photoPath: true } } },
    });
    res.json({ success: true, data: pcs });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody((v) => pcSchema.parse(v)), async (req, res, next) => {
  try {
    const body = req.body as PcInput;
    const code = body.code.trim().toUpperCase();
    const pc = await prisma.pc.create({ data: { code, name: body.name ?? null } });
    res.status(201).json({ success: true, data: pc });
  } catch (err) {
    next(err);
  }
});

router.post('/bulk', validateBody((v) => bulkSchema.parse(v)), async (req, res, next) => {
  try {
    const { codes } = req.body as BulkInput;
    const unique = [...new Set(codes.map((c) => c.trim().toUpperCase()))];
    let created = 0;
    let skipped = 0;
    for (const code of unique) {
      const exists = await prisma.pc.findUnique({ where: { code } });
      if (exists) {
        skipped++;
        continue;
      }
      await prisma.pc.create({ data: { code } });
      created++;
    }
    res.json({ success: true, created, skipped });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody((v) => pcSchema.partial().parse(v)), async (req, res, next) => {
  try {
    const body = req.body as Partial<PcInput>;
    const data: { code?: string; name?: string | null } = {};
    if (body.code !== undefined) data.code = body.code.trim().toUpperCase();
    if (body.name !== undefined) data.name = body.name;
    const pc = await prisma.pc.update({ where: { id: req.params.id }, data });
    res.json({ success: true, data: pc });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      const sessions = await tx.examSession.findMany({
        where: { pcId: req.params.id },
        select: { id: true },
      });
      const sessionIds = sessions.map((s) => s.id);
      await tx.examAnswer.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await tx.examResult.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await tx.examSession.deleteMany({ where: { id: { in: sessionIds } } });
      await tx.pc.delete({ where: { id: req.params.id } });
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;