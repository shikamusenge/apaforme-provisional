import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { markPaymentFailed, markPaymentPaid } from '../lib/payments/fulfil.js';

export const adminPaymentsRouter = Router();
adminPaymentsRouter.use(requireAdmin);

const select = {
  id: true,
  candidateId: true,
  kind: true,
  courseId: true,
  examId: true,
  trials: true,
  amount: true,
  provider: true,
  status: true,
  phoneNumber: true,
  note: true,
  createdAt: true,
  paidAt: true,
  candidate: { select: { firstName: true, lastName: true, middleName: true, phone: true } },
  course: { select: { titles: true, code: true } },
  exam: { select: { title: true } },
} as const;

function dto(p: Record<string, any>) {
  return {
    id: p.id,
    kind: p.kind,
    trials: p.trials,
    amount: p.amount,
    provider: p.provider,
    status: p.status,
    phoneNumber: p.phoneNumber,
    note: p.note,
    createdAt: p.createdAt,
    paidAt: p.paidAt,
    student: p.candidate
      ? { id: p.candidateId, name: `${p.candidate.firstName} ${p.candidate.lastName}`.trim(), phone: p.candidate.phone }
      : null,
    courseTitle: p.course?.titles?.find((t: { lang: string }) => t.lang === 'EN')?.title ?? p.course?.code ?? null,
    examTitle: p.exam?.title ?? null,
  };
}

/** Every portal payment, newest first; ?status= PENDING | SUCCESS | FAILED | CANCELLED */
adminPaymentsRouter.get('/', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const payments = await prisma.payment.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
      select,
    });
    const pending = await prisma.payment.count({ where: { status: 'PENDING' } });
    res.json({ success: true, data: payments.map(dto), pending });
  } catch (err) {
    next(err);
  }
});

adminPaymentsRouter.get('/:id', async (req, res, next) => {
  try {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, select });
    if (!payment) throw new AppError(404, 'Payment not found');
    res.json({ success: true, data: dto(payment) });
  } catch (err) {
    next(err);
  }
});

/** Confirm a payment (manual confirmation, or a fix for a stuck gateway row). */
adminPaymentsRouter.post('/:id/approve', validateBody((v) => z.object({}).passthrough().parse(v)), async (req, res, next) => {
  try {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, select });
    if (!payment) throw new AppError(404, 'Payment not found');
    if (payment.status === 'SUCCESS') throw new AppError(409, 'This payment is already approved.');
    const paid = await markPaymentPaid(payment.id);
    res.json({ success: true, data: paid ? dto({ ...payment, ...paid }) : dto(payment) });
  } catch (err) {
    next(err);
  }
});

/** Refuse a payment — no entitlement is granted. */
adminPaymentsRouter.post('/:id/reject', validateBody((v) => z.object({}).passthrough().parse(v)), async (req, res, next) => {
  try {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, select });
    if (!payment) throw new AppError(404, 'Payment not found');
    if (payment.status !== 'PENDING') throw new AppError(409, 'Only pending payments can be rejected.');
    const failed = await markPaymentFailed(payment.id);
    res.json({ success: true, data: failed ? dto({ ...payment, ...failed }) : dto(payment) });
  } catch (err) {
    next(err);
  }
});

export default adminPaymentsRouter;
