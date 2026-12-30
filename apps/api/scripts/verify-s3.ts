/**
 * Bootstraps the local MinIO/S3 bucket (if missing) and verifies end-to-end
 * presigned PUT upload -> GET download -> SHA-256 byte integrity via CKMOS API.
 *
 * Usage: pnpm test:s3
 */
import { createHash, createHmac } from 'node:crypto';

const S3_ENDPOINT = (process.env.S3_ENDPOINT || 'http://localhost:9000').replace(/\/+$/, '');
const S3_REGION = process.env.S3_REGION || 'ap-south-1';
const S3_BUCKET = process.env.S3_BUCKET || 'ckmos-local';
const S3_ACCESS_KEY_ID = process.env.S3_ACCESS_KEY_ID || 'ckmos-local-key';
const S3_SECRET_ACCESS_KEY = process.env.S3_SECRET_ACCESS_KEY || 'ckmos-local-secret';
const RAW_API_BASE = (process.env.API_BASE_URL || 'http://localhost:4000/api/v1').replace(/\/+$/, '');
const API_BASE = RAW_API_BASE.endsWith('/api/v1') ? RAW_API_BASE : `${RAW_API_BASE}/api/v1`;

function sha256Hex(v: string | Buffer): string {
  return createHash('sha256').update(v).digest('hex');
}

function hmac(key: Buffer | string, v: string): Buffer {
  return createHmac('sha256', key).update(v, 'utf8').digest();
}

function signS3Request(method: 'PUT' | 'DELETE', path: string) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const host = new URL(S3_ENDPOINT).host;
  const payloadHash = sha256Hex('');
  const credentialScope = `${dateStamp}/${S3_REGION}/s3/aws4_request`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = [method, path, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${S3_SECRET_ACCESS_KEY}`, dateStamp), S3_REGION), 's3'), 'aws4_request');
  const sig = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return {
    Authorization: `AWS4-HMAC-SHA256 Credential=${S3_ACCESS_KEY_ID}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${sig}`,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
}

async function ensureBucket() {
  const headers = signS3Request('PUT', `/${S3_BUCKET}`);
  const res = await fetch(`${S3_ENDPOINT}/${S3_BUCKET}`, { method: 'PUT', headers });
  if (res.ok || res.status === 409) {
    console.log(`Bucket ready: ${S3_BUCKET} (HTTP ${res.status})`);
    return;
  }
  const text = await res.text();
  throw new Error(`Failed to create bucket ${S3_BUCKET}: HTTP ${res.status} ${text}`);
}

async function main() {
  await ensureBucket();

  const syntheticPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8');
  const checksum = sha256Hex(syntheticPdf);

  const issueRes = await fetch(`${API_BASE}/documents/upload-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: 'verify-smoke.pdf',
      mimeType: 'application/pdf',
      sizeBytes: syntheticPdf.length,
      classification: 'INTERNAL',
      checksumSha256: checksum,
    }),
  });
  if (!issueRes.ok) {
    throw new Error(`upload-url failed: HTTP ${issueRes.status} ${await issueRes.text()}`);
  }
  const issued = (await issueRes.json()) as {
    document: { id: string; storageKey: string };
    uploadUrl: string;
  };

  const putRes = await fetch(issued.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/pdf' },
    body: syntheticPdf,
  });
  if (!putRes.ok) {
    throw new Error(`MinIO PUT failed: HTTP ${putRes.status} ${await putRes.text()}`);
  }

  const dlMetaRes = await fetch(`${API_BASE}/documents/${issued.document.id}/download-url`);
  if (!dlMetaRes.ok) {
    throw new Error(`download-url failed: HTTP ${dlMetaRes.status} ${await dlMetaRes.text()}`);
  }
  const { downloadUrl } = (await dlMetaRes.json()) as { downloadUrl: string };

  const getRes = await fetch(downloadUrl);
  if (!getRes.ok) {
    throw new Error(`MinIO GET failed: HTTP ${getRes.status} ${await getRes.text()}`);
  }
  const downloaded = Buffer.from(await getRes.arrayBuffer());
  const downloadedHash = sha256Hex(downloaded);

  if (downloadedHash !== checksum) {
    throw new Error(`SHA-256 mismatch! expected=${checksum} got=${downloadedHash}`);
  }

  // Clean up synthetic object from MinIO
  const delPath = `/${S3_BUCKET}/${issued.document.storageKey.split('/').map(encodeURIComponent).join('/')}`;
  await fetch(`${S3_ENDPOINT}${delPath}`, { method: 'DELETE', headers: signS3Request('DELETE', delPath) });

  console.log(JSON.stringify({
    status: 'PASS',
    bucket: S3_BUCKET,
    storageKey: issued.document.storageKey,
    bytes: downloaded.length,
    sha256: downloadedHash,
  }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
