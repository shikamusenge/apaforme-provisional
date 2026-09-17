import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin, type AuthedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { toLanguage } from '../utils/helpers.js';

const router = Router();

function signToken(adminId: string): string {
  return jwt.sign({ adminId, role: 'admin' }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

router.post('/login', validateBody((v) => loginSchema.parse(v)), async (req, res, next) => {
  try {
    const { username, password } = req.body;
    const admin = await prisma.admin.findUnique({ where: { username } });
    if (!admin) throw new AppError(401, 'Invalid username or password');

    const ok = await bcrypt.compare(password, admin.passwordHash);
    if (!ok) throw new AppError(401, 'Invalid username or password');

    const token = signToken(admin.id);
    res.json({
      success: true,
      token,
      admin: { id: admin.id, username: admin.username, name: admin.name, lang: admin.lang },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAdmin, async (req: AuthedRequest, res, next) => {
  try {
    const admin = await prisma.admin.findUnique({ where: { id: req.adminId } });
    if (!admin) throw new AppError(404, 'Admin not found');
    res.json({
      success: true,
      admin: { id: admin.id, username: admin.username, name: admin.name, lang: admin.lang },
    });
  } catch (err) {
    next(err);
  }
});

const upsertAdminSchema = z.object({
  username: z.string().min(3).optional(),
  password: z.string().min(6).optional(),
  name: z.string().optional().nullable(),
  lang: z.enum(['KI', 'EN', 'FR']).optional(),
});

router.put('/me', validateBody((v) => upsertAdminSchema.parse(v)), requireAdmin, async (req: AuthedRequest, res, next) => {
  try {
    const { username, password, name, lang } = req.body;
    const data: Record<string, unknown> = {};
    if (username) data.username = username;
    if (name !== undefined) data.name = name;
    if (lang) data.lang = toLanguage(lang);
    if (password) data.passwordHash = await bcrypt.hash(password, 10);

    const admin = await prisma.admin.update({ where: { id: req.adminId }, data });
    res.json({
      success: true,
      admin: { id: admin.id, username: admin.username, name: admin.name, lang: admin.lang },
    });
  } catch (err) {
    next(err);
  }
});

export default router;