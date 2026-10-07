import type { Payment } from '@prisma/client';
import { prisma } from '../prisma.js';
import { AppError } from '../errors.js';

/**
 * Flip a payment to SUCCESS exactly once and hand over what it bought:
 * COURSE → a CourseAccess row, TRIALS → purchasedTrials on the candidate.
 * The `status: { not: 'SUCCESS' }` guard makes poll, callback and admin
 * approval all safe to race — only the first transition fulfils.
 */
export async function markPaymentPaid(paymentId: string, providerRef?: string | null): Promise<Payment | null> {
  if (providerRef) {
    const clash = await prisma.payment.findUnique({ where: { providerRef } });
    if (clash && clash.id !== paymentId) throw new AppError(409, 'This transaction reference is already used.');
  }

  const transition = await prisma.payment.updateMany({
    where: { id: paymentId, status: { not: 'SUCCESS' } },
    data: { status: 'SUCCESS', paidAt: new Date(), ...(providerRef ? { providerRef } : {}) },
  });
  if (transition.count === 0) return null; // already fulfilled (or cancelled)

  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) return null;

  if (payment.kind === 'COURSE' && payment.courseId) {
    const existing = await prisma.courseAccess.findUnique({
      where: { courseId_candidateId: { courseId: payment.courseId, candidateId: payment.candidateId } },
    });
    if (!existing) {
      await prisma.courseAccess.create({
        data: { courseId: payment.courseId, candidateId: payment.candidateId, paymentId: payment.id },
      });
    }
  } else if (payment.kind === 'TRIALS' && payment.trials > 0) {
    await prisma.candidate.update({
      where: { id: payment.candidateId },
      data: { purchasedTrials: { increment: payment.trials } },
    });
  }
  return payment;
}

/** PENDING → FAILED (used by the demo gateway and rejected callbacks). */
export async function markPaymentFailed(paymentId: string): Promise<Payment | null> {
  const transition = await prisma.payment.updateMany({
    where: { id: paymentId, status: 'PENDING' },
    data: { status: 'FAILED' },
  });
  if (transition.count === 0) return null;
  return prisma.payment.findUnique({ where: { id: paymentId } });
}
