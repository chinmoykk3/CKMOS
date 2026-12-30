import type { DoubleEntryLine } from './finance.calc';

export function validateConcessionAmount(
  invoiceAmountPaise: bigint,
  alreadyPaidPaise: bigint,
  alreadyConcededPaise: bigint,
  concessionPaise: bigint,
): { ok: true } | { ok: false; code: string; message: string } {
  if (concessionPaise <= 0n) {
    return {
      ok: false,
      code: 'INVALID_CONCESSION_AMOUNT',
      message: 'Concession amount must be a positive integer in minor units (paise).',
    };
  }
  const remaining = invoiceAmountPaise - alreadyPaidPaise - alreadyConcededPaise;
  if (concessionPaise > remaining) {
    return {
      ok: false,
      code: 'CONCESSION_EXCEEDS_BALANCE',
      message: `Concession exceeds remaining unsettled balance (${remaining < 0n ? '0' : remaining.toString()} paise).`,
    };
  }
  return { ok: true };
}

export function validateRefundAmount(
  alreadyPaidPaise: bigint,
  alreadyRefundedPaise: bigint,
  refundPaise: bigint,
): { ok: true } | { ok: false; code: string; message: string } {
  if (refundPaise <= 0n) {
    return {
      ok: false,
      code: 'INVALID_REFUND_AMOUNT',
      message: 'Refund amount must be a positive integer in minor units (paise).',
    };
  }
  const refundable = alreadyPaidPaise - alreadyRefundedPaise;
  if (refundable <= 0n) {
    return {
      ok: false,
      code: 'NO_REFUNDABLE_BALANCE',
      message: 'No settled balance remains available to refund on this invoice.',
    };
  }
  if (refundPaise > refundable) {
    return {
      ok: false,
      code: 'REFUND_EXCEEDS_PAID',
      message: `Refund exceeds refundable paid balance (${refundable.toString()} paise).`,
    };
  }
  return { ok: true };
}

export function buildDoubleEntryConcessionLines(
  referenceId: string,
  amountPaise: bigint,
  currency: string,
  description: string,
): [DoubleEntryLine, DoubleEntryLine] {
  return [
    {
      entryType: 'DEBIT',
      accountCode: 'CONCESSION_EXPENSE',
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

export function buildDoubleEntryRefundLines(
  referenceId: string,
  amountPaise: bigint,
  currency: string,
  description: string,
): [DoubleEntryLine, DoubleEntryLine] {
  return [
    {
      entryType: 'DEBIT',
      accountCode: 'FEE_REFUND_PAYABLE',
      referenceId,
      amountPaise,
      currency,
      description,
    },
    {
      entryType: 'CREDIT',
      accountCode: 'CASH_BANK',
      referenceId,
      amountPaise,
      currency,
      description,
    },
  ];
}

export function computeReconciliationSummary(
  expectedPaise: bigint,
  settledPaise: bigint,
): { variancePaise: bigint; status: 'BALANCED' | 'DISCREPANCY' } {
  const variancePaise = settledPaise - expectedPaise;
  return {
    variancePaise,
    status: variancePaise === 0n ? 'BALANCED' : 'DISCREPANCY',
  };
}
