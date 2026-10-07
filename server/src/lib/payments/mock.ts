import type { GatewayStatus, InitiateInput, InitiateResult, PaymentGateway } from './types.js';

/**
 * Demo gateway: nothing is collected. The portal flips the payment through the
 * `/payments/:id/simulate` endpoint (success or failure), which is what makes
 * this provider useful for development and demonstrations.
 */
export const mockGateway: PaymentGateway = {
  id: 'MOCK',
  async initiate(input: InitiateInput): Promise<InitiateResult> {
    return {
      providerRef: `MOCK-${input.paymentId}`,
      checkout: { mode: 'mock', amount: input.amount, currency: input.currency },
    };
  },
  async getStatus(): Promise<GatewayStatus> {
    return 'PENDING';
  },
};

/** The manual provider never contacts a gateway: the student sends money to
 * the printed till/number and the admin confirms it in the admin panel. */
export const manualGateway: PaymentGateway = {
  id: 'MANUAL',
  async initiate(input: InitiateInput): Promise<InitiateResult> {
    return {
      providerRef: `MANUAL-${input.paymentId}`,
      checkout: { mode: 'manual', amount: input.amount, currency: input.currency },
    };
  },
};
