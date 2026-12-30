import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export type PaymentProvider = 'mock' | 'razorpay' | 'stripe';

export interface ParsedGatewaySettlement {
  referenceNo: string;
  providerRef: string;
  invoiceNo?: string;
  amountPaise: bigint;
  idempotencyKey: string;
}

function safeHexEqual(expectedHex: string, actualHex: string): boolean {
  const a = Buffer.from(expectedHex.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(actualHex.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

/**
 * Verifies Razorpay X-Razorpay-Signature (HMAC-SHA256 hex over exact raw request body).
 */
export function verifyRazorpaySignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !signatureHeader) return false;
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return safeHexEqual(expected, signatureHeader);
}

/**
 * Verifies Stripe-Signature (`t=<unix>,v1=<hex>`) with replay-window protection.
 */
export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string | undefined,
  toleranceSec = 300,
  nowSec = Math.floor(Date.now() / 1000),
): { ok: boolean; reason?: string } {
  if (!secret || !signatureHeader) {
    return { ok: false, reason: 'Missing Stripe webhook secret or signature header.' };
  }
  const parts = new Map<string, string[]>();
  for (const segment of signatureHeader.split(',')) {
    const idx = segment.indexOf('=');
    if (idx <= 0) continue;
    const key = segment.slice(0, idx).trim();
    const val = segment.slice(idx + 1).trim();
    const prev = parts.get(key) ?? [];
    prev.push(val);
    parts.set(key, prev);
  }

  const tsRaw = parts.get('t')?.[0];
  const v1List = parts.get('v1') ?? [];
  const ts = Number(tsRaw);
  if (!tsRaw || !Number.isInteger(ts) || v1List.length === 0) {
    return { ok: false, reason: 'Malformed Stripe-Signature header.' };
  }
  if (Math.abs(nowSec - ts) > toleranceSec) {
    return { ok: false, reason: 'Stripe webhook timestamp is outside tolerance window.' };
  }

  const expected = createHmac('sha256', secret).update(`${ts}.${rawBody}`, 'utf8').digest('hex');
  const matched = v1List.some((sig) => safeHexEqual(expected, sig));
  return matched ? { ok: true } : { ok: false, reason: 'Stripe webhook signature mismatch.' };
}

function parsePositiveIntegerPaise(raw: unknown): bigint | null {
  if (typeof raw === 'bigint') return raw > 0n ? raw : null;
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw <= 0) return null;
    return BigInt(raw);
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const v = BigInt(raw.trim());
    return v > 0n ? v : null;
  }
  return null;
}

/**
 * Normalizes Razorpay, Stripe, or mock settlement webhook payloads strictly in integer minor units.
 */
export function parseGatewaySettlement(
  provider: PaymentProvider,
  body: Record<string, unknown>,
): { ok: true; data: ParsedGatewaySettlement } | { ok: false; reason: string } {
  if (provider === 'razorpay') {
    const payload = (body.payload ?? {}) as Record<string, unknown>;
    const paymentObj = ((payload.payment as Record<string, unknown>)?.entity ??
      {}) as Record<string, unknown>;
    const notes = (paymentObj.notes ?? {}) as Record<string, unknown>;
    const paymentId = typeof paymentObj.id === 'string' ? paymentObj.id.trim() : '';
    const amountPaise = parsePositiveIntegerPaise(paymentObj.amount);
    if (!paymentId || !amountPaise) {
      return { ok: false, reason: 'Invalid Razorpay payment.entity id or integer amount.' };
    }
    return {
      ok: true,
      data: {
        referenceNo: `RZP-${paymentId}`,
        providerRef: paymentId,
        invoiceNo: typeof notes.invoiceNo === 'string' ? notes.invoiceNo.trim() : undefined,
        amountPaise,
        idempotencyKey: `razorpay:${paymentId}`,
      },
    };
  }

  if (provider === 'stripe') {
    const dataObj = ((body.data as Record<string, unknown>)?.object ??
      {}) as Record<string, unknown>;
    const metadata = (dataObj.metadata ?? {}) as Record<string, unknown>;
    const intentId = typeof dataObj.id === 'string' ? dataObj.id.trim() : '';
    const amountPaise = parsePositiveIntegerPaise(dataObj.amount_received ?? dataObj.amount);
    if (!intentId || !amountPaise) {
      return { ok: false, reason: 'Invalid Stripe data.object id or integer amount.' };
    }
    return {
      ok: true,
      data: {
        referenceNo: `STR-${intentId}`,
        providerRef: intentId,
        invoiceNo: typeof metadata.invoiceNo === 'string' ? metadata.invoiceNo.trim() : undefined,
        amountPaise,
        idempotencyKey: `stripe:${intentId}`,
      },
    };
  }

  // Mock provider (for local sandbox testing)
  const paymentId =
    typeof body.providerRef === 'string' && body.providerRef.trim()
      ? body.providerRef.trim()
      : `mock_${randomUUID().slice(0, 12)}`;
  const amountPaise = parsePositiveIntegerPaise(body.amountPaise);
  if (!amountPaise) {
    return { ok: false, reason: 'amountPaise must be a positive integer.' };
  }
  return {
    ok: true,
    data: {
      referenceNo: `MOCK-${paymentId}`,
      providerRef: paymentId,
      invoiceNo: typeof body.invoiceNo === 'string' ? body.invoiceNo.trim() : undefined,
      amountPaise,
      idempotencyKey: `mock:${paymentId}`,
    },
  };
}

export function buildCheckoutOrderPreview(input: {
  provider: PaymentProvider;
  invoiceId: string;
  invoiceNo: string;
  amountPaise: bigint;
  currency: string;
}) {
  const orderId =
    input.provider === 'razorpay'
      ? `order_${randomUUID().replace(/-/g, '').slice(0, 14)}`
      : input.provider === 'stripe'
        ? `pi_${randomUUID().replace(/-/g, '').slice(0, 24)}`
        : `mock_ord_${randomUUID().slice(0, 12)}`;

  return {
    provider: input.provider,
    orderId,
    invoiceId: input.invoiceId,
    invoiceNo: input.invoiceNo,
    amountPaise: input.amountPaise.toString(),
    currency: input.currency,
    mode: input.provider === 'mock' ? 'sandbox' : 'configured-preview',
    notes: { invoiceNo: input.invoiceNo },
  };
}
