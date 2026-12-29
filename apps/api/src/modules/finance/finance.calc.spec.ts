import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocatePaymentToInvoice,
  buildDoubleEntryPaymentLines,
  computeInvoiceStatus,
} from './finance.calc';

describe('finance integer-paise math and ledger entries', () => {
  it('computes invoice status accurately without floats', () => {
    assert.equal(computeInvoiceStatus(4500000n, 4500000n, '2026-09-30', '2026-10-01'), 'PAID');
    assert.equal(computeInvoiceStatus(4500000n, 1500000n, '2026-09-30', '2026-10-01'), 'PARTIAL');
    assert.equal(computeInvoiceStatus(4500000n, 0n, '2026-09-30', '2026-10-01'), 'OVERDUE');
    assert.equal(computeInvoiceStatus(4500000n, 0n, '2026-10-15', '2026-10-01'), 'ISSUED');
  });

  it('allocates full and partial payments and blocks overpayments', () => {
    const partial = allocatePaymentToInvoice(4500000n, 0n, 2000000n, '2026-12-31', '2026-10-01');
    assert.equal(partial.ok, true);
    if (partial.ok) {
      assert.equal(partial.newPaidPaise, 2000000n);
      assert.equal(partial.newStatus, 'PARTIAL');
    }

    const settle = allocatePaymentToInvoice(4500000n, 2000000n, 2500000n, '2026-12-31', '2026-10-01');
    assert.equal(settle.ok, true);
    if (settle.ok) {
      assert.equal(settle.newStatus, 'PAID');
    }

    const over = allocatePaymentToInvoice(4500000n, 2000000n, 3000000n, '2026-12-31', '2026-10-01');
    assert.equal(over.ok, false);
    if (!over.ok) {
      assert.equal(over.code, 'OVERPAYMENT_NOT_ALLOWED');
    }

    const alreadyPaid = allocatePaymentToInvoice(4500000n, 4500000n, 100n, '2026-12-31', '2026-10-01');
    assert.equal(alreadyPaid.ok, false);
    if (!alreadyPaid.ok) {
      assert.equal(alreadyPaid.code, 'INVOICE_ALREADY_PAID');
    }
  });

  it('emits balanced double-entry debit and credit lines', () => {
    const [debit, credit] = buildDoubleEntryPaymentLines('pay-1', 4500000n, 'INR', 'Tuition fee');
    assert.equal(debit.entryType, 'DEBIT');
    assert.equal(credit.entryType, 'CREDIT');
    assert.equal(debit.amountPaise, credit.amountPaise);
    assert.equal(debit.accountCode, 'CASH_BANK');
    assert.equal(credit.accountCode, 'FEE_RECEIVABLE');
  });
});
