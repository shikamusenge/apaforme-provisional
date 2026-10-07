import { config } from '../../config.js';
import { AppError } from '../errors.js';
import type { GatewayStatus, InitiateInput, InitiateResult, PaymentGateway } from './types.js';
import { normalizeMsisdn } from './types.js';

const cfg = () => config.payment.airtel;

let cached: { token: string; expiresAt: number } | null = null;

/** Airtel Africa OAuth token, cached until it expires. */
async function accessToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  const basic = Buffer.from(`${cfg().clientId}:${cfg().clientSecret}`).toString('base64');
  const res = await fetch(`${cfg().apiBase}/auth/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new AppError(502, `Airtel auth failed (${res.status})`);
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new AppError(502, 'Airtel auth returned no token');
  cached = { token: body.access_token, expiresAt: Date.now() + (Number(body.expires_in) || 300) * 1000 - 30_000 };
  return cached.token;
}

/**
 * Airtel Money (standard Pay API). Needs AIRTEL_CLIENT_ID + AIRTEL_CLIENT_SECRET.
 * Confirmation normally arrives through the notification callback URL; when the
 * dashboard has no callback configured the portal keeps polling getStatus().
 */
export const airtelMomoGateway: PaymentGateway = {
  id: 'MOMO_AIRTEL',

  async initiate(input: InitiateInput): Promise<InitiateResult> {
    if (!cfg().clientId || !cfg().clientSecret) {
      throw new AppError(503, 'Airtel Money payments are not configured yet. Use the demo or manual payment.');
    }
    if (!input.phoneNumber) throw new AppError(400, 'A mobile money number is required.');

    const token = await accessToken();
    const callback = config.payment.baseUrl.replace(/\/$/, '') + '/api/payments/callback';
    const res = await fetch(`${cfg().apiBase}/standard/v1/pay`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Country': 'RW',
        'X-Currency': input.currency,
      },
      body: JSON.stringify({
        reference: input.paymentId,
        subscriber: {
          country: 'RW',
          currency: input.currency,
          msisdn: normalizeMsisdn(input.phoneNumber),
        },
        transaction: {
          amount: String(input.amount),
          country: 'RW',
          currency: input.currency,
        },
        notificationCallback: cfg().callbackUrl || callback,
        serviceNotificationUrl: cfg().callbackUrl || callback,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new AppError(502, `Airtel pay request failed (${res.status}): ${text.slice(0, 200)}`);
    }
    const body = (await res.json().catch(() => ({}))) as { data?: { transaction?: { id?: string } } };
    return {
      providerRef: body.data?.transaction?.id || `AIRTEL-${input.paymentId}`,
      checkout: { mode: 'momo_airtel', phoneNumber: normalizeMsisdn(input.phoneNumber) },
    };
  },

  async getStatus(ref: string): Promise<GatewayStatus> {
    if (!cfg().clientId || !cfg().clientSecret) return 'PENDING';
    try {
      const token = await accessToken();
      const res = await fetch(`${cfg().apiBase}/standard/v1/transactions/${encodeURIComponent(ref)}`, {
        headers: { Authorization: `Bearer ${token}`, 'X-Country': 'RW', 'X-Currency': config.payment.currency },
      });
      if (!res.ok) return 'PENDING';
      const body = (await res.json()) as { data?: { transaction?: { status?: string; state?: string } }; status?: { statusCode?: string } };
      const s = String(body.data?.transaction?.status || body.data?.transaction?.state || '').toUpperCase();
      if (s === 'SUCCESS' || s === 'COMPLETED' || s === 'SUCCESSFUL') return 'SUCCESS';
      if (s === 'FAILED' || s === 'ERROR') return 'FAILED';
      return 'PENDING';
    } catch {
      return 'PENDING';
    }
  },
};
