import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canApprovePayrollRun,
  computeNetSalaryPaise,
  defaultBasicPaiseForDesignation,
  isValidPeriodMonth,
  sumPayrollNetPaise,
} from './hr.rules';

test('isValidPeriodMonth enforces YYYY-MM format with valid month numbers', () => {
  assert.equal(isValidPeriodMonth('2026-12'), true);
  assert.equal(isValidPeriodMonth('2026-01'), true);
  assert.equal(isValidPeriodMonth('2026-13'), false);
  assert.equal(isValidPeriodMonth('2026-00'), false);
  assert.equal(isValidPeriodMonth('26-12'), false);
});

test('computeNetSalaryPaise and sumPayrollNetPaise use exact BigInt paise math', () => {
  assert.equal(computeNetSalaryPaise(7200000n, 1440000n, 864000n), 7776000n);
  assert.equal(computeNetSalaryPaise(100000n, 0n, 200000n), 0n);
  assert.equal(sumPayrollNetPaise([{ netPaise: 1000n }, { netPaise: 2500n }]), 3500n);
});

test('canApprovePayrollRun allows only DRAFT runs and maps designations cleanly', () => {
  assert.equal(canApprovePayrollRun('DRAFT'), true);
  assert.equal(canApprovePayrollRun('APPROVED'), false);
  assert.equal(canApprovePayrollRun('DISBURSED'), false);
  assert.equal(defaultBasicPaiseForDesignation('Head of Department'), 12500000n);
  assert.equal(defaultBasicPaiseForDesignation('Professor'), 11000000n);
  assert.equal(defaultBasicPaiseForDesignation('Assistant Professor'), 7200000n);
  assert.equal(defaultBasicPaiseForDesignation('Lab Assistant'), 7200000n);
});
