import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(requireAdmin);

const MAC_RE = /^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/;

function normalizeMac(mac: string): string {
  return mac.replace(/[^0-9A-Fa-f]/g, '').toUpperCase().replace(/(.{2})(?=.)/g, '$1:');
}

const pcSchema = z.object({
  code: z.string().min(1).max(64),
  name: z.string().max(100).optional().nullable(),
  macAddress: z
    .string()
    .regex(MAC_RE, 'Invalid MAC address — expected e.g. 3C:FD:FE:9B:02:44')
    .max(64),
});
type PcInput = z.infer<typeof pcSchema>;

const bulkSchema = z.object({
  codes: z.array(z.string().min(1)).min(1).max(500),
  // Optional parallel list of MAC addresses (one per code). When omitted the
  // stations are created without a MAC and the administrator can add them per
  // station afterwards (edit).
  macs: z.array(z.string().regex(MAC_RE, 'Invalid MAC address')).max(500).optional(),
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
    const macAddress = normalizeMac(body.macAddress);
    const existing = await prisma.pc.findUnique({ where: { macAddress } });
    if (existing) throw new AppError(409, `MAC address ${macAddress} is already used by ${existing.code}`);
    const pc = await prisma.pc.create({ data: { code, name: body.name ?? null, macAddress } });
    res.status(201).json({ success: true, data: pc });
  } catch (err) {
    next(err);
  }
});

router.post('/bulk', validateBody((v) => bulkSchema.parse(v)), async (req, res, next) => {
  try {
    const { codes, macs } = req.body as BulkInput;
    const unique = [...new Set(codes.map((c) => c.trim().toUpperCase()))];
    if (macs && macs.length !== unique.length) throw new AppError(400, 'The MAC addresses list must match the codes (one per station)');
    const macCodes = new Map<string, string>();
    let created = 0;
    let skipped = 0;
    for (let i = 0; i < unique.length; i++) {
      const code = unique[i];
      const mac = macs ? normalizeMac(macs[i]) : undefined;
      if (mac) {
        const conflict = await prisma.pc.findUnique({ where: { macAddress: mac } });
        if (conflict) throw new AppError(409, `MAC address ${mac} is already used by ${conflict.code}`);
        macCodes.set(code, mac);
      }
      const exists = await prisma.pc.findUnique({ where: { code } });
      if (exists) {
        skipped++;
        continue;
      }
      await prisma.pc.create({ data: { code, macAddress: macCodes.get(code) } });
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
    const data: { code?: string; name?: string | null; macAddress?: string } = {};
    if (body.code !== undefined) data.code = body.code.trim().toUpperCase();
    if (body.name !== undefined) data.name = body.name;
    if (body.macAddress !== undefined) {
      const macAddress = normalizeMac(body.macAddress);
      const conflict = await prisma.pc.findFirst({ where: { macAddress, NOT: { id: req.params.id } } });
      if (conflict) throw new AppError(409, `MAC address ${macAddress} is already used by ${conflict.code}`);
      data.macAddress = macAddress;
    }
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