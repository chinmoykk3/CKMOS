import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptSecret,
  encryptSecret,
  generateWebhookSecret,
  signWebhookPayload,
  validateWebhookUrl,
  verifyWebhookSignature,
} from './webhook-signing';

describe('webhook signing, encryption, and SSRF guard', () => {
  it('signs and verifies payloads with replay protection', () => {
    const secret = generateWebhookSecret();
    assert.ok(secret.startsWith('whsec_'));
    const body = JSON.stringify({ event: 'attendance.updated', count: 60 });
    const now = 1767000000;
    const header = signWebhookPayload(secret, now, body);

    assert.equal(verifyWebhookSignature(secret, header, body, { nowSec: now + 30 }), true);
    assert.equal(verifyWebhookSignature(secret, header, `${body} `, { nowSec: now + 30 }), false);
    assert.equal(verifyWebhookSignature('whsec_wrong', header, body, { nowSec: now + 30 }), false);
    assert.equal(verifyWebhookSignature(secret, header, body, { nowSec: now + 600 }), false);
  });

  it('encrypts and decrypts secrets round-trip with AES-256-GCM', () => {
    const key = 'test-deployment-key-material-32bytes!';
    const secret = generateWebhookSecret();
    const enc = encryptSecret(secret, key);
    assert.notEqual(enc, secret);
    assert.equal(enc.includes(secret), false);
    assert.equal(decryptSecret(enc, key), secret);
    assert.throws(() => decryptSecret(enc, 'wrong-key'));
  });

  it('enforces HTTPS and blocks SSRF metadata / localhost targets', () => {
    assert.equal(validateWebhookUrl('https://n8n.myuniversity.edu/webhook/ckmos').ok, true);
    assert.equal(validateWebhookUrl('http://n8n.myuniversity.edu/webhook/ckmos').ok, false);
    assert.equal(validateWebhookUrl('https://169.254.169.254/latest/meta-data').ok, false);
    assert.equal(validateWebhookUrl('http://localhost:5678/webhook/test').ok, false);
    assert.equal(
      validateWebhookUrl('http://localhost:5678/webhook/test', { allowHttpLocalhost: true }).ok,
      true,
    );
  });
});
