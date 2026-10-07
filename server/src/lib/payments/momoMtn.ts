import crypto from 'node:crypto';
import { config } from '../../config.js';
import { AppError } from '../errors.js';
import type { GatewayStatus, InitiateInput, InitiateResult, PaymentGateway } from './types.js';
import { normalizeMsisdn } from './types.js';

const cfg = () => config.payment.mtn;

function headers(): Record<string, string> {
  return {
    'X-Target-Environment': cfg().targetEnv,
    'Ocp-Apim-Subscription-Key': cfg().subKey,
    Authorization: `Bearer ${cfg().apiKey}`,
    'Content-Type': 'application/json',
  };
}

/**
 * MTN Mobile Money (MoMo Collections API v1.0).
 * Needs MOMO_SUBSCRIPTION_KEY + MOMO_API_KEY (developer portal); without them
 * every initiate() fails with 503 so the portal can fall back to demo/manual.
 * Confirmation arrives through the X-Callback-Url and/or getStatus polling.
 */
export const mtnMomoGateway: PaymentGateway = {
  id: 'MOMO_MTN',

  async initiate(input: InitiateInput): Promise<InitiateResult> {
    if (!cfg().subKey || !cfg().apiKey) {
      throw new AppError(503, 'MTN MoMo payments are not configured yet. Use the demo or manual payment.');
    }
    if (!input.phoneNumber) throw new AppError(400, 'A mobile money number is required.');

    const ref = crypto.randomUUID();
    const callback = config.payment.baseUrl.replace(/\/$/, '') + '/api/payments/callback';
    const res = await fetch(`${cfg().apiBase}/collection/v1_0/requestToPay`, {
      method: 'POST',
      headers: {
        ...headers(),
        'X-Reference-Id': ref,
        'X-Callback-Url': cfg().callbackUrl || callback,
      },
      body: JSON.stringify({
        externalId: input.paymentId,
        amount: String(input.amount),
        currency: input.currency,
        payer: { partyIdType: 'MSISDN', partyId: normalizeMsisdn(input.phoneNumber) },
        payerMessage: input.description,
        payeeNote: input.paymentId,
      }),
    });
    if (!res.ok && res.status !== 202) {
      const text = await res.text().catch(() => '');
      throw new AppError(502, `MTN MoMo request failed (${res.status}): ${text.slice(0, 200)}`);
    }
    return {
      providerRef: ref,
      checkout: { mode: 'momo_mtn', phoneNumber: normalizeMsisdn(input.phoneNumber) },
    };
  },

  async getStatus(ref: string): Promise<GatewayStatus> {
    if (!cfg().subKey || !cfg().apiKey) return 'PENDING';
    try {
      const res = await fetch(`${cfg().apiBase}/collection/v1_0/transaction/${ref}`, { headers: headers() });
      if (!res.ok) return 'PENDING';
      const body = (await res.json()) as { status?: string };
      const s = String(body.status || '').toUpperCase();
      if (s === 'SUCCESSFUL' || s === 'SUCCESS') return 'SUCCESS';
      if (s === 'FAILED') return 'FAILED';
      return 'PENDING';
    } catch {
      return 'PENDING';
    }
  },
};
