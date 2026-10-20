import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin, type AuthedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { toLanguage } from '../utils/helpers.js';

const router = Router();
router.use(requireAdmin);

const adminSchema = z.object({
  username: z.string().min(3).max(40),
  password: z.string().min(6).max(200),
  name: z.string().max(100).optional().nullable(),
  lang: z.enum(['KI', 'EN', 'FR']).optional(),
});

const safe = { id: true, username: true, name: true, lang: true, createdAt: true } as const;

async function assertUsernameFree(username: string, exceptId?: string): Promise<void> {
  const clash = await prisma.admin.findFirst({
    where: { username, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new AppError(409, `Username "${username}" is already taken.`);
}

// Public to admins only: every route below sits behind requireAdmin.
router.get('/', async (req: AuthedRequest, res, next) => {
  try {
    const admins = await prisma.admin.findMany({ orderBy: { username: 'asc' }, select: safe });
    res.json({ success: true, data: admins.map((a) => ({ ...a, isSelf: a.id === req.adminId })) });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody((v) => adminSchema.parse(v)), async (req, res, next) => {
  try {
    const data = req.body as z.infer<typeof adminSchema>;
    const username = data.username.trim().toLowerCase();
    await assertUsernameFree(username);
    const admin = await prisma.admin.create({
      data: {
        username,
        passwordHash: await bcrypt.hash(data.password, 10),
        name: data.name?.trim() || null,
        lang: toLanguage(data.lang || 'EN'),
      },
      select: safe,
    });
    res.status(201).json({ success: true, data: admin });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateBody((v) => adminSchema.partial().parse(v)), async (req, res, next) => {
  try {
    const data = req.body as Partial<z.infer<typeof adminSchema>>;
    const id = req.params.id;
    const existing = await prisma.admin.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new AppError(404, 'Admin not found');

    const username = data.username?.trim().toLowerCase();
    if (username) await assertUsernameFree(username, id);

    const admin = await prisma.admin.update({
      where: { id },
      data: {
        ...(username ? { username } : {}),
        ...(data.password ? { passwordHash: await bcrypt.hash(data.password, 10) } : {}),
        ...(data.name !== undefined ? { name: data.name?.trim() || null } : {}),
        ...(data.lang ? { lang: toLanguage(data.lang) } : {}),
      },
      select: safe,
    });
    res.json({ success: true, data: admin });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthedRequest, res, next) => {
  try {
    const id = req.params.id;
    if (id === req.adminId) throw new AppError(403, 'You cannot delete your own account.');
    const existing = await prisma.admin.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new AppError(404, 'Admin not found');
    if ((await prisma.admin.count()) <= 1) throw new AppError(400, 'Cannot delete the last administrator.');
    await prisma.admin.delete({ where: { id } });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
