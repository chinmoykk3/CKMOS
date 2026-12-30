import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDoubleEntryConcessionLines,
  buildDoubleEntryRefundLines,
  computeReconciliationSummary,
  validateConcessionAmount,
  validateRefundAmount,
} from './finance-lifecycle.calc';

test('validateConcessionAmount enforces integer balance bounds', () => {
  assert.equal(validateConcessionAmount(500000n, 100000n, 50000n, 350000n).ok, true);
  assert.equal(validateConcessionAmount(500000n, 100000n, 50000n, 350001n).ok, false);
  assert.equal(validateConcessionAmount(500000n, 0n, 0n, 0n).ok, false);
});

test('validateRefundAmount blocks over-refunds and empty paid balances', () => {
  assert.equal(validateRefundAmount(400000n, 100000n, 300000n).ok, true);
  assert.equal(validateRefundAmount(400000n, 100000n, 300001n).ok, false);
  assert.equal(validateRefundAmount(0n, 0n, 5000n).ok, false);
});

test('concession and refund double-entry lines balance exactly', () => {
  const [cDr, cCr] = buildDoubleEntryConcessionLines('conc-1', 25000n, 'INR', 'Merit waiver');
  assert.equal(cDr.entryType, 'DEBIT');
  assert.equal(cCr.entryType, 'CREDIT');
  assert.equal(cDr.amountPaise, cCr.amountPaise);

  const [rDr, rCr] = buildDoubleEntryRefundLines('ref-1', 15000n, 'INR', 'Withdrawal refund');
  assert.equal(rDr.entryType, 'DEBIT');
  assert.equal(rCr.entryType, 'CREDIT');
  assert.equal(rDr.amountPaise, rCr.amountPaise);
});

test('computeReconciliationSummary detects balanced and discrepant batches', () => {
  assert.deepEqual(computeReconciliationSummary(100000n, 100000n), {
    variancePaise: 0n,
    status: 'BALANCED',
  });
  assert.deepEqual(computeReconciliationSummary(100000n, 98500n), {
    variancePaise: -1500n,
    status: 'DISCREPANCY',
  });
});
