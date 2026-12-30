import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import {
  buildCheckoutOrderPreview,
  parseGatewaySettlement,
  verifyRazorpaySignature,
  verifyStripeSignature,
} from './payment-gateway';

test('verifyRazorpaySignature validates exact rawBody HMAC-SHA256 hex digest', () => {
  const raw = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_123', amount: 4500000 } } } });
  const secret = 'rzp_test_secret_123';
  const sig = createHmac('sha256', secret).update(raw, 'utf8').digest('hex');

  assert.equal(verifyRazorpaySignature(raw, sig, secret), true);
  assert.equal(verifyRazorpaySignature(raw + ' ', sig, secret), false);
  assert.equal(verifyRazorpaySignature(raw, 'deadbeef', secret), false);
  assert.equal(verifyRazorpaySignature(raw, sig, undefined), false);
});

test('verifyStripeSignature validates timestamp window and HMAC-SHA256 v1 signature', () => {
  const raw = JSON.stringify({ id: 'evt_1', data: { object: { id: 'pi_123', amount_received: 50000 } } });
  const secret = 'whsec_test_456';
  const nowSec = 1700000000;
  const v1 = createHmac('sha256', secret).update(`${nowSec}.${raw}`, 'utf8').digest('hex');
  const header = `t=${nowSec},v1=${v1}`;

  assert.equal(verifyStripeSignature(raw, header, secret, 300, nowSec + 100).ok, true);
  assert.equal(verifyStripeSignature(raw, header, secret, 300, nowSec + 400).ok, false);
  assert.equal(verifyStripeSignature(raw, `t=${nowSec},v1=bad`, secret, 300, nowSec).ok, false);
  assert.equal(verifyStripeSignature(raw, 'malformed', secret, 300, nowSec).ok, false);
});

test('parseGatewaySettlement normalizes integer paise and rejects floats or negatives', () => {
  const rzp = parseGatewaySettlement('razorpay', {
    payload: {
      payment: {
        entity: { id: 'pay_abc', amount: 125000, notes: { invoiceNo: 'INV-2026-001' } },
      },
    },
  });
  assert.equal(rzp.ok, true);
  if (rzp.ok) {
    assert.equal(rzp.data.amountPaise, 125000n);
    assert.equal(rzp.data.invoiceNo, 'INV-2026-001');
    assert.equal(rzp.data.idempotencyKey, 'razorpay:pay_abc');
  }

  const badFloat = parseGatewaySettlement('stripe', {
    data: { object: { id: 'pi_bad', amount_received: 125.5 } },
  });
  assert.equal(badFloat.ok, false);

  const badNeg = parseGatewaySettlement('mock', { amountPaise: -100 });
  assert.equal(badNeg.ok, false);
});

test('buildCheckoutOrderPreview returns integer minor unit strings without floats', () => {
  const order = buildCheckoutOrderPreview({
    provider: 'razorpay',
    invoiceId: 'inv-id-1',
    invoiceNo: 'INV-100',
    amountPaise: 4500000n,
    currency: 'INR',
  });
  assert.equal(order.provider, 'razorpay');
  assert.equal(order.amountPaise, '4500000');
  assert.match(order.orderId, /^order_/);
});
