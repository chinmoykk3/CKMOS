import type { InvoiceStatus } from '@ckmos/shared-types';

/**
 * Computes invoice status strictly from integer minor units (paise) and academic due date.
 */
export function computeInvoiceStatus(
  amountPaise: bigint,
  paidPaise: bigint,
  dueDateIso: string,
  todayIso: string,
): InvoiceStatus {
  if (paidPaise >= amountPaise && amountPaise > 0n) return 'PAID';
  if (paidPaise > 0n) return 'PARTIAL';
  if (dueDateIso < todayIso) return 'OVERDUE';
  return 'ISSUED';
}

/**
 * Validates and allocates a payment strictly in integer paise.
 * Rejects zero/negative payments and overpayments.
 */
export function allocatePaymentToInvoice(
  amountPaise: bigint,
  alreadyPaidPaise: bigint,
  paymentPaise: bigint,
  dueDateIso: string,
  todayIso: string,
):
  | { ok: true; appliedPaise: bigint; newPaidPaise: bigint; newStatus: InvoiceStatus }
  | { ok: false; code: string; message: string } {
  if (paymentPaise <= 0n) {
    return {
      ok: false,
      code: 'INVALID_PAYMENT_AMOUNT',
      message: 'Payment amount must be a positive integer in minor units (paise).',
    };
  }
  const balance = amountPaise - alreadyPaidPaise;
  if (balance <= 0n) {
    return {
      ok: false,
      code: 'INVOICE_ALREADY_PAID',
      message: 'This invoice is already fully settled.',
    };
  }
  if (paymentPaise > balance) {
    return {
      ok: false,
      code: 'OVERPAYMENT_NOT_ALLOWED',
      message: `Payment exceeds remaining balance (${balance.toString()} paise).`,
    };
  }
  const newPaidPaise = alreadyPaidPaise + paymentPaise;
  return {
    ok: true,
    appliedPaise: paymentPaise,
    newPaidPaise,
    newStatus: computeInvoiceStatus(amountPaise, newPaidPaise, dueDateIso, todayIso),
  };
}

export interface DoubleEntryLine {
  entryType: 'DEBIT' | 'CREDIT';
  accountCode: string;
  referenceId: string;
  amountPaise: bigint;
  currency: string;
  description: string;
}

/**
 * Produces balanced double-entry append-only ledger lines for a verified fee settlement.
 */
export function buildDoubleEntryPaymentLines(
  referenceId: string,
  amountPaise: bigint,
  currency: string,
  description: string,
): [DoubleEntryLine, DoubleEntryLine] {
  return [
    {
      entryType: 'DEBIT',
      accountCode: 'CASH_BANK',
      referenceId,
      amountPaise,
      currency,
      description,
    },
    {
      entryType: 'CREDIT',
      accountCode: 'FEE_RECEIVABLE',
      referenceId,
      amountPaise,
      currency,
      description,
    },
  ];
}
