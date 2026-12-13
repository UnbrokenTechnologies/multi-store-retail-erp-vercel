import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  PaymentExecutionMode,
  PaymentMethod,
  PaymentOrderStatus,
  PaymentProviderCode,
} from '@multi-store-retail-erp/types';
import { assertSafeIntegerMinor, generateIdempotencyKey } from '@multi-store-retail-erp/utils';

export const SUPPORTED_PAYMENT_PROVIDERS: PaymentProviderCode[] = [
  'razorpay',
  'phonepe',
  'paytm',
  'pinelabs',
  'worldline',
  'cashfree',
  'bharatpe',
];

export type MockScenario =
  | 'success'
  | 'failed'
  | 'pending'
  | 'timeout'
  | 'partial_payment'
  | 'refund'
  | 'settlement';

export interface SplitPaymentPart {
  method: PaymentMethod;
  provider?: PaymentProviderCode;
  amountMinor: number;
  reference?: string;
  confirmed?: boolean;
}

export interface DynamicUpiQrResult {
  orderId: string;
  provider: PaymentProviderCode;
  mode: PaymentExecutionMode;
  amountMinor: number;
  qrPayload: string;
  expiresAt: string;
  status: PaymentOrderStatus;
}

export interface EdcTerminalRequest {
  terminalRef: string;
  registerId: string;
  provider: PaymentProviderCode;
  amountMinor: number;
  idempotencyKey: string;
  mode: PaymentExecutionMode;
  scenario?: MockScenario;
}

export interface EdcTerminalResponse {
  authorized: boolean;
  status: PaymentOrderStatus;
  externalRef: string;
  authCode?: string;
  maskedCardLast4?: string;
  mode: PaymentExecutionMode;
  message: string;
}

export interface PaymentRefundResult {
  refundId: string;
  transactionRef: string;
  amountMinor: number;
  status: 'refunded' | 'pending' | 'failed';
  mode: PaymentExecutionMode;
}

export interface PaymentProviderAdapter {
  readonly code: PaymentProviderCode;
  readonly supportsUpiQr: boolean;
  readonly supportsEdc: boolean;
  createDynamicUpiQr(params: {
    orderId: string;
    amountMinor: number;
    merchantVpa?: string;
    merchantName?: string;
    expiresInSeconds?: number;
    mode: PaymentExecutionMode;
    hasCredentials?: boolean;
  }): Promise<DynamicUpiQrResult>;
  chargeEdcTerminal(req: EdcTerminalRequest & { hasCredentials?: boolean }): Promise<EdcTerminalResponse>;
  verifyWebhookSignature(rawBody: string, signatureHex: string, secret: string): boolean;
  refundTransaction(params: {
    transactionRef: string;
    amountMinor: number;
    mode: PaymentExecutionMode;
    hasCredentials?: boolean;
  }): Promise<PaymentRefundResult>;
}

const VALID_STATE_TRANSITIONS: Record<PaymentOrderStatus, PaymentOrderStatus[]> = {
  draft: ['pending', 'paid', 'failed', 'cancelled'],
  pending: ['authorized', 'partially_paid', 'paid', 'failed', 'expired', 'cancelled'],
  authorized: ['paid', 'partially_paid', 'failed', 'cancelled'],
  partially_paid: ['paid', 'partially_refunded', 'refunded', 'cancelled'],
  paid: ['partially_refunded', 'refunded'],
  failed: ['pending', 'cancelled'],
  expired: ['pending', 'cancelled'],
  cancelled: [],
  partially_refunded: ['refunded'],
  refunded: [],
};

export function canTransitionPaymentStatus(
  from: PaymentOrderStatus,
  to: PaymentOrderStatus,
): boolean {
  if (from === to) return true;
  return VALID_STATE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertPaymentTransition(from: PaymentOrderStatus, to: PaymentOrderStatus): void {
  if (!canTransitionPaymentStatus(from, to)) {
    throw new Error(`Invalid payment status transition: ${from} -> ${to}`);
  }
}

export function validateHybridPayments(
  parts: SplitPaymentPart[],
  invoiceTotalMinor: number,
  options: { allowPartial?: boolean } = {},
): {
  totalAllocatedMinor: number;
  totalConfirmedMinor: number;
  remainingMinor: number;
  invoicePaid: boolean;
  status: PaymentOrderStatus;
} {
  assertSafeIntegerMinor(invoiceTotalMinor, 'invoiceTotalMinor');
  if (invoiceTotalMinor < 0) throw new Error('Invoice total cannot be negative');

  if (parts.length === 0 && invoiceTotalMinor === 0) {
    return {
      totalAllocatedMinor: 0,
      totalConfirmedMinor: 0,
      remainingMinor: 0,
      invoicePaid: true,
      status: 'paid',
    };
  }

  for (const part of parts) {
    assertSafeIntegerMinor(part.amountMinor, 'part.amountMinor');
    if (part.amountMinor <= 0) {
      throw new Error('Every payment split line must be greater than zero');
    }
    if ((part.method === 'upi' || part.method === 'debit_card' || part.method === 'credit_card') && !part.provider) {
      throw new Error(`Payment provider is required for ${part.method}`);
    }
    if (part.provider && !SUPPORTED_PAYMENT_PROVIDERS.includes(part.provider)) {
      throw new Error(`Unsupported payment provider: ${part.provider}`);
    }
  }

  const totalAllocatedMinor = parts.reduce((sum, p) => sum + p.amountMinor, 0);
  if (!options.allowPartial && totalAllocatedMinor !== invoiceTotalMinor) {
    throw new Error(
      `Payment allocation mismatch: allocated ${totalAllocatedMinor}, required ${invoiceTotalMinor}`,
    );
  }
  if (totalAllocatedMinor > invoiceTotalMinor) {
    throw new Error('Payment allocation exceeds invoice total');
  }

  const totalConfirmedMinor = parts
    .filter((p) => p.confirmed !== false)
    .reduce((sum, p) => sum + p.amountMinor, 0);

  const remainingMinor = Math.max(0, invoiceTotalMinor - totalConfirmedMinor);
  const invoicePaid = remainingMinor === 0 && totalConfirmedMinor === invoiceTotalMinor;

  const status: PaymentOrderStatus = invoicePaid
    ? 'paid'
    : totalConfirmedMinor > 0
      ? 'partially_paid'
      : 'pending';

  return {
    totalAllocatedMinor,
    totalConfirmedMinor,
    remainingMinor,
    invoicePaid,
    status,
  };
}

export function verifyHmacSha256Signature(
  rawBody: string,
  providedHexSignature: string,
  webhookSecret: string,
): boolean {
  if (!providedHexSignature || !webhookSecret) return false;
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(providedHexSignature.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

class BasePaymentAdapter implements PaymentProviderAdapter {
  constructor(
    public readonly code: PaymentProviderCode,
    public readonly supportsUpiQr: boolean,
    public readonly supportsEdc: boolean,
  ) {}

  async createDynamicUpiQr(params: {
    orderId: string;
    amountMinor: number;
    merchantVpa?: string;
    merchantName?: string;
    expiresInSeconds?: number;
    mode: PaymentExecutionMode;
    hasCredentials?: boolean;
  }): Promise<DynamicUpiQrResult> {
    assertSafeIntegerMinor(params.amountMinor, 'amountMinor');
    if (params.amountMinor <= 0) throw new Error('UPI QR amount must be positive');

    if (params.mode !== 'MOCK' && !params.hasCredentials) {
      throw new Error(
        `${this.code} ${params.mode} mode requires configured merchant credentials before initiating live/sandbox UPI orders`,
      );
    }

    const ttl = params.expiresInSeconds ?? 300;
    const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();
    const vpa = params.merchantVpa || `${this.code}.mock@upi`;
    const name = encodeURIComponent(params.merchantName || 'Retail ERP Merchant');
    const amountMajor = (params.amountMinor / 100).toFixed(2);
    const qrPayload = `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${name}&tr=${encodeURIComponent(params.orderId)}&am=${amountMajor}&cu=INR`;

    return {
      orderId: params.orderId,
      provider: this.code,
      mode: params.mode,
      amountMinor: params.amountMinor,
      qrPayload,
      expiresAt,
      status: 'pending',
    };
  }

  async chargeEdcTerminal(
    req: EdcTerminalRequest & { hasCredentials?: boolean },
  ): Promise<EdcTerminalResponse> {
    assertSafeIntegerMinor(req.amountMinor, 'amountMinor');
    if (req.mode !== 'MOCK' && !req.hasCredentials) {
      throw new Error(`${this.code} ${req.mode} EDC charge requires terminal credentials`);
    }

    const scenario = req.scenario ?? 'success';
    const externalRef = generateIdempotencyKey(`${this.code}-edc`);

    if (scenario === 'failed' || scenario === 'timeout') {
      return {
        authorized: false,
        status: scenario === 'timeout' ? 'expired' : 'failed',
        externalRef,
        mode: req.mode,
        message: `Mock EDC ${scenario} on terminal ${req.terminalRef}`,
      };
    }

    if (scenario === 'pending') {
      return {
        authorized: false,
        status: 'pending',
        externalRef,
        mode: req.mode,
        message: `Mock EDC waiting for card tap on ${req.terminalRef}`,
      };
    }

    return {
      authorized: true,
      status: 'paid',
      externalRef,
      authCode: 'MOCKAUTH01',
      maskedCardLast4: '4242',
      mode: req.mode,
      message: `Mock EDC approved on ${req.terminalRef}`,
    };
  }

  verifyWebhookSignature(rawBody: string, signatureHex: string, secret: string): boolean {
    return verifyHmacSha256Signature(rawBody, signatureHex, secret);
  }

  async refundTransaction(params: {
    transactionRef: string;
    amountMinor: number;
    mode: PaymentExecutionMode;
    hasCredentials?: boolean;
  }): Promise<PaymentRefundResult> {
    assertSafeIntegerMinor(params.amountMinor, 'amountMinor');
    if (params.amountMinor <= 0) throw new Error('Refund amount must be positive');
    if (params.mode !== 'MOCK' && !params.hasCredentials) {
      throw new Error(`${this.code} ${params.mode} refund requires merchant credentials`);
    }

    return {
      refundId: generateIdempotencyKey(`${this.code}-ref`),
      transactionRef: params.transactionRef,
      amountMinor: params.amountMinor,
      status: 'refunded',
      mode: params.mode,
    };
  }
}

const ADAPTER_REGISTRY: Record<PaymentProviderCode, PaymentProviderAdapter> = {
  razorpay: new BasePaymentAdapter('razorpay', true, true),
  phonepe: new BasePaymentAdapter('phonepe', true, false),
  paytm: new BasePaymentAdapter('paytm', true, true),
  pinelabs: new BasePaymentAdapter('pinelabs', true, true),
  worldline: new BasePaymentAdapter('worldline', true, true),
  cashfree: new BasePaymentAdapter('cashfree', true, false),
  bharatpe: new BasePaymentAdapter('bharatpe', true, true),
};

export function getPaymentProviderAdapter(code: PaymentProviderCode): PaymentProviderAdapter {
  const adapter = ADAPTER_REGISTRY[code];
  if (!adapter) {
    throw new Error(`Unknown payment provider adapter: ${code}`);
  }
  return adapter;
}
