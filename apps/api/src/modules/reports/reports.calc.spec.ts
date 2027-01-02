import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aggregateFeeDefaulters,
  computeCollectionPercent,
  computeGradeDistribution,
} from './reports.calc';

test('computeGradeDistribution sorts grades in academic order with percentages', () => {
  const result = computeGradeDistribution(['B', 'A+', 'O', 'A+', 'F', 'A']);
  assert.deepEqual(
    result.map((r) => [r.grade, r.count]),
    [
      ['O', 1],
      ['A+', 2],
      ['A', 1],
      ['B', 1],
      ['F', 1],
    ],
  );
  assert.equal(result.find((r) => r.grade === 'A+')?.percent, 33.3);
  assert.deepEqual(computeGradeDistribution([]), []);
});

test('computeCollectionPercent handles exact BigInt paise ratios safely', () => {
  assert.equal(computeCollectionPercent(0n, 0n), 0);
  assert.equal(computeCollectionPercent(100000n, 25000n), 25);
  assert.equal(computeCollectionPercent(300000n, 200000n), 66.6);
  assert.equal(computeCollectionPercent(100000n, 150000n), 100);
});

test('aggregateFeeDefaulters sums pending BigInt balances and ranks highest first', () => {
  const rows = aggregateFeeDefaulters([
    {
      studentId: 's1',
      registrationNumber: 'R1',
      fullName: 'One',
      departmentCode: 'CSE',
      status: 'OVERDUE',
      amountPaise: 500000n,
      paidPaise: 100000n,
    },
    {
      studentId: 's1',
      registrationNumber: 'R1',
      fullName: 'One',
      departmentCode: 'CSE',
      status: 'PARTIAL',
      amountPaise: 200000n,
      paidPaise: 0n,
    },
    {
      studentId: 's2',
      registrationNumber: 'R2',
      fullName: 'Two',
      departmentCode: 'ECE',
      status: 'PAID',
      amountPaise: 300000n,
      paidPaise: 300000n,
    },
    {
      studentId: 's3',
      registrationNumber: 'R3',
      fullName: 'Three',
      departmentCode: 'ME',
      status: 'OVERDUE',
      amountPaise: 900000n,
      paidPaise: 100000n,
    },
  ]);

  assert.equal(rows.length, 2);
  assert.equal(rows[0].studentId, 's3');
  assert.equal(rows[0].pendingPaise, 800000n);
  assert.equal(rows[1].studentId, 's1');
  assert.equal(rows[1].pendingPaise, 600000n);
  assert.equal(rows[1].invoiceCount, 2);
});
