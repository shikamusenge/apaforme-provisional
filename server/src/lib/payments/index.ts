import { config } from '../../config.js';
import { AppError } from '../errors.js';
import { airtelMomoGateway } from './momoAirtel.js';
import { mtnMomoGateway } from './momoMtn.js';
import { manualGateway, mockGateway } from './mock.js';
import type { PaymentGateway, PaymentProviderId } from './types.js';

export * from './types.js';

export const gateways: Record<PaymentProviderId, PaymentGateway> = {
  MOMO_MTN: mtnMomoGateway,
  MOMO_AIRTEL: airtelMomoGateway,
  MOCK: mockGateway,
  MANUAL: manualGateway,
};

export function gatewayFor(id: string): PaymentGateway {
  const gateway = gateways[id as PaymentProviderId];
  if (!gateway) throw new AppError(400, `Unknown payment provider: ${id}`);
  return gateway;
}

export const PROVIDER_LABELS: Record<PaymentProviderId, string> = {
  MOMO_MTN: 'MTN Mobile Money',
  MOMO_AIRTEL: 'Airtel Money',
  MOCK: 'Demo payment',
  MANUAL: 'Manual payment',
};

/** What the portal may offer right now — real mobile money only when configured. */
export function availableProviders(): { id: PaymentProviderId; label: string; configured: boolean }[] {
  const mtnOn = Boolean(config.payment.mtn.subKey && config.payment.mtn.apiKey);
  const airtelOn = Boolean(config.payment.airtel.clientId && config.payment.airtel.clientSecret);
  return [
    { id: 'MOMO_MTN', label: PROVIDER_LABELS.MOMO_MTN, configured: mtnOn },
    { id: 'MOMO_AIRTEL', label: PROVIDER_LABELS.MOMO_AIRTEL, configured: airtelOn },
    { id: 'MOCK', label: PROVIDER_LABELS.MOCK, configured: true },
    { id: 'MANUAL', label: PROVIDER_LABELS.MANUAL, configured: true },
  ];
}
