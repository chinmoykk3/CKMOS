import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatIndianInteger, formatPaiseToINR, formatMinorUnits } from './index';

describe('INR integer paise formatting', () => {
  it('formats Indian digit grouping correctly', () => {
    assert.equal(formatIndianInteger(0), '0');
    assert.equal(formatIndianInteger(999), '999');
    assert.equal(formatIndianInteger(1248), '1,248');
    assert.equal(formatIndianInteger(482300), '4,82,300');
    assert.equal(formatIndianInteger(48230000), '4,82,30,000');
    assert.equal(formatIndianInteger(-125000), '-1,25,000');
  });

  it('formats integer paise without floating-point errors', () => {
    assert.equal(formatPaiseToINR(48230000), '₹ 4,82,300');
    assert.equal(formatPaiseToINR(48230050), '₹ 4,82,300.50');
    assert.equal(formatPaiseToINR(48230005), '₹ 4,82,300.05');
    assert.equal(formatPaiseToINR(48230000, { showDecimals: true }), '₹ 4,82,300.00');
    assert.equal(formatPaiseToINR(4823000000n), '₹ 4,82,30,000');
  });

  it('supports fallback ISO currency formatting', () => {
    assert.equal(formatMinorUnits(123456, 'USD'), 'USD 1,234.56');
  });
});
