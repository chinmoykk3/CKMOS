import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString('base64url')}`;
}

/**
 * Produces an X-CKMOS-Signature header value: "t=<unix_sec>,v1=<hmac_sha256_hex>".
 * Standard pattern compatible with standalone n8n Webhook/Crypto verification.
 */
export function signWebhookPayload(
  secret: string,
  timestampSec: number,
  rawBody: string,
): string {
  const signedPayload = `${timestampSec}.${rawBody}`;
  const digest = createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return `t=${timestampSec},v1=${digest}`;
}

export function verifyWebhookSignature(
  secret: string,
  signatureHeader: string,
  rawBody: string,
  options: { nowSec?: number; maxSkewSec?: number } = {},
): boolean {
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const maxSkewSec = options.maxSkewSec ?? 300;

  const parts = Object.fromEntries(
    signatureHeader.split(',').map((segment) => {
      const idx = segment.indexOf('=');
      return idx === -1 ? [segment.trim(), ''] : [segment.slice(0, idx).trim(), segment.slice(idx + 1).trim()];
    }),
  );

  const ts = Number(parts.t);
  const receivedHex = parts.v1;
  if (!Number.isInteger(ts) || !receivedHex) return false;
  if (Math.abs(nowSec - ts) > maxSkewSec) return false;

  const expectedHex = createHmac('sha256', secret)
    .update(`${ts}.${rawBody}`, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const receivedBuf = Buffer.from(receivedHex, 'utf8');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return timingSafeEqual(expectedBuf, receivedBuf);
}

function deriveKey(keyMaterial: string): Buffer {
  return createHash('sha256').update(keyMaterial, 'utf8').digest();
}

/**
 * Encrypts a webhook signing secret using AES-256-GCM before storing in PostgreSQL.
 */
export function encryptSecret(plaintext: string, keyMaterial: string): string {
  const key = deriveKey(keyMaterial);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${authTag.toString('base64')}.${ciphertext.toString('base64')}`;
}

export function decryptSecret(encoded: string, keyMaterial: string): string {
  const [ivB64, tagB64, dataB64] = encoded.split('.');
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Malformed encrypted webhook secret.');
  }
  const key = deriveKey(keyMaterial);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return plaintext.toString('utf8');
}

const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  '0.0.0.0',
]);

/**
 * Validates outbound webhook URLs against protocol downgrade and basic SSRF targets.
 * Allows HTTP localhost only when allowHttpLocalhost is explicitly enabled (development).
 */
export function validateWebhookUrl(
  rawUrl: string,
  options: { allowHttpLocalhost?: boolean } = {},
): { ok: true; normalized: string } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Webhook targetUrl must be a valid URL.' };
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '::1';

  if (BLOCKED_HOSTS.has(host) || host.startsWith('169.254.')) {
    return { ok: false, reason: 'Webhook targetUrl cannot point to link-local or metadata hosts.' };
  }

  if (parsed.protocol === 'https:') {
    if (isLocalhost && !options.allowHttpLocalhost) {
      return { ok: false, reason: 'Webhook targetUrl cannot point to localhost in production.' };
    }
    return { ok: true, normalized: parsed.toString() };
  }

  if (parsed.protocol === 'http:' && isLocalhost && options.allowHttpLocalhost) {
    return { ok: true, normalized: parsed.toString() };
  }

  return { ok: false, reason: 'Webhook targetUrl must use HTTPS.' };
}
