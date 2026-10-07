import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AppError } from '../lib/errors.js';
import { config } from '../config.js';
import { prisma } from '../lib/prisma.js';

export interface AuthedRequest extends Request {
  adminId?: string;
  candidateId?: string;
}

export const requireAdmin = async (
  req: AuthedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new AppError(401, 'Not authenticated');

    const token = header.slice(7);
    const payload = jwt.verify(token, config.jwtSecret) as { adminId: string; role: string };

    if (payload.role !== 'admin') throw new AppError(401, 'Not an admin');

    const admin = await prisma.admin.findUnique({ where: { id: payload.adminId } });
    if (!admin) throw new AppError(401, 'Admin no longer exists');

    req.adminId = admin.id;
    next();
  } catch (err) {
    if (err instanceof AppError) next(err);
    else next(new AppError(401, 'Invalid or expired token'));
  }
};

/** Student-portal token: JWT signed with role 'student' + the candidate id. */
export const requireStudent = async (
  req: AuthedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new AppError(401, 'Not authenticated');

    const token = header.slice(7);
    const payload = jwt.verify(token, config.jwtSecret) as { candidateId?: string; role?: string };
    if (payload.role !== 'student' || !payload.candidateId) throw new AppError(401, 'Not a student account');

    const candidate = await prisma.candidate.findUnique({ where: { id: payload.candidateId } });
    if (!candidate) throw new AppError(401, 'Account no longer exists');
    if (candidate.status === 'BLOCKED') throw new AppError(403, 'This account is blocked. Contact the centre.');

    req.candidateId = candidate.id;
    next();
  } catch (err) {
    if (err instanceof AppError) next(err);
    else next(new AppError(401, 'Invalid or expired token'));
  }
};