export type PaymentProviderId = 'MOMO_MTN' | 'MOMO_AIRTEL' | 'MOCK' | 'MANUAL';
export type GatewayStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export interface InitiateInput {
  paymentId: string;
  /** Price in the payment currency (RWF). */
  amount: number;
  currency: string;
  /** MSISDN the student picked for mobile money (MOMO_* providers only). */
  phoneNumber?: string | null;
  /** Human-readable line shown on the phone / statement. */
  description: string;
}

export interface InitiateResult {
  /** Gateway transaction reference — stored on Payment.providerRef. */
  providerRef: string;
  /** Anything the portal should show while waiting (usually empty). */
  checkout: Record<string, unknown>;
}

export interface PaymentGateway {
  readonly id: PaymentProviderId;
  /** Start collecting. Throws AppError(503) when credentials are missing. */
  initiate(input: InitiateInput): Promise<InitiateResult>;
  /** Current gateway status for a reference; undefined when unsupported. */
  getStatus?(providerRef: string): Promise<GatewayStatus>;
}

/** 0781234567 / +250 78 123 4567 → 250781234567 (Rwandan MSISDN). */
export function normalizeMsisdn(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `250${digits.slice(1)}`;
  else if (digits.startsWith('7') || digits.startsWith('8')) digits = `250${digits}`;
  return digits;
}
