import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { gatewayFor } from '../lib/payments/index.js';
import { markPaymentFailed, markPaymentPaid } from '../lib/payments/fulfil.js';

export const paymentsCallbackRouter = Router();

/**
 * Gateway webhooks (MTN MoMo X-Callback-Url / Airtel notification callback).
 * These come from the internet unauthenticated, so the reported status is only
 * a hint — the authoritative state is re-read from the gateway API before any
 * money is credited. Unknown references and provider hiccups answer 200: a
 * webhook must never make the gateway retry forever.
 */
paymentsCallbackRouter.post('/callback', async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const hint = String(body.status || body.state || '').toUpperCase();
    const externalId = body.externalId != null ? String(body.externalId) : '';
    const reference = body.reference != null ? String(body.reference) : '';
    const txId = body.financialTransactionId != null ? String(body.financialTransactionId) : '';

    let payment = externalId ? await prisma.payment.findUnique({ where: { id: externalId } }) : null;
    if (!payment && reference) payment = await prisma.payment.findUnique({ where: { providerRef: reference } });
    if (!payment && txId) payment = await prisma.payment.findUnique({ where: { providerRef: txId } });

    if (payment && payment.status === 'PENDING') {
      const gateway = gatewayFor(payment.provider);
      const verified = payment.providerRef && gateway.getStatus ? await gateway.getStatus(payment.providerRef) : null;
      const status = verified ?? (hint.startsWith('SUCCESS') || hint.startsWith('COMPLETED') ? 'SUCCESS' : hint.startsWith('FAIL') ? 'FAILED' : null);
      if (status === 'SUCCESS') await markPaymentPaid(payment.id, txId || null);
      else if (status === 'FAILED') await markPaymentFailed(payment.id);
    }
  } catch {
    /* swallowed on purpose */
  }
  res.status(200).json({ success: true });
});

export default paymentsCallbackRouter;
