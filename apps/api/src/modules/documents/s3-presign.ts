import { createHash, createHmac, randomUUID } from 'node:crypto';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function validateDocumentUploadMeta(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}): { ok: true; safeFileName: string } | { ok: false; code: string; message: string } {
  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  if (!safeName || safeName === '.' || safeName === '..') {
    return {
      ok: false,
      code: 'INVALID_FILE_NAME',
      message: 'Provide a valid document file name.',
    };
  }
  if (!ALLOWED_DOCUMENT_MIMES.has(input.mimeType.toLowerCase())) {
    return {
      ok: false,
      code: 'UNSUPPORTED_MIME_TYPE',
      message: 'Only PDF, PNG, JPEG, and WebP documents are allowed.',
    };
  }
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      code: 'INVALID_FILE_SIZE',
      message: `Document size must be between 1 byte and ${MAX_DOCUMENT_BYTES} bytes (10 MB).`,
    };
  }
  return { ok: true, safeFileName: safeName };
}

export function buildTenantStorageKey(tenantId: string, safeFileName: string): string {
  return `tenants/${tenantId}/documents/${randomUUID()}-${safeFileName}`;
}

export function detectMimeFromMagicBytes(header: Buffer): string | null {
  if (!header || header.length === 0) return null;
  if (header.subarray(0, 5).equals(Buffer.from('%PDF-'))) return 'application/pdf';
  if (
    header.length >= 8 &&
    header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    header.length >= 12 &&
    header.subarray(0, 4).equals(Buffer.from('RIFF')) &&
    header.subarray(8, 12).equals(Buffer.from('WEBP'))
  ) {
    return 'image/webp';
  }
  return null;
}

export function verifyUploadedMagicBytes(
  declaredMime: string,
  header: Buffer,
): { safe: boolean; detectedMime: string | null; scanStatus: 'CLEAN' | 'QUARANTINED'; flags: string[] } {
  const normalized = (declaredMime || '').trim().toLowerCase();
  const flags: string[] = [];

  if (header.length === 0) {
    return { safe: false, detectedMime: null, scanStatus: 'QUARANTINED', flags: ['EMPTY_FILE_HEADER'] };
  }
  if (header.subarray(0, 2).equals(Buffer.from('MZ'))) flags.push('EXECUTABLE_PE_DETECTED');
  if (header.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) flags.push('EXECUTABLE_ELF_DETECTED');
  if (header.subarray(0, 2).equals(Buffer.from('#!'))) flags.push('SHELL_SCRIPT_DETECTED');

  const headText = header.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script') ||
    headText.startsWith('<svg')
  ) {
    flags.push('ACTIVE_MARKUP_DETECTED');
  }

  const detectedMime = detectMimeFromMagicBytes(header);
  if (!detectedMime) flags.push('UNRECOGNIZED_FILE_SIGNATURE');
  else if (detectedMime !== normalized) flags.push('MIME_TYPE_MISMATCH');

  const safe = flags.length === 0 && detectedMime === normalized;
  return {
    safe,
    detectedMime,
    scanStatus: safe ? 'CLEAN' : 'QUARANTINED',
    flags,
  };
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

function encodeRfc3986(input: string): string {
  return encodeURIComponent(input).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Generates an AWS SigV4 presigned URL compatible with S3, MinIO, and Cloudflare R2
 * using Node native crypto (zero SDK bloat). Never exposes secretAccessKey to clients.
 */
export function createS3PresignedUrl(params: {
  method: 'GET' | 'PUT';
  endpoint: string; // e.g., http://localhost:9000
  region: string;
  bucket: string;
  key: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresSec?: number;
  now?: Date;
}): string {
  const expiresSec = Math.min(Math.max(30, params.expiresSec ?? 300), 3600);
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${params.region}/s3/aws4_request`;

  const base = new URL(params.endpoint);
  const canonicalUri = `/${encodeRfc3986(params.bucket)}/${params.key
    .split('/')
    .map(encodeRfc3986)
    .join('/')}`;

  const queryEntries: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${params.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSec)],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  queryEntries.sort(([a], [b]) => a.localeCompare(b));

  const canonicalQuery = queryEntries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuery,
    `host:${base.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, params.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return `${base.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
