import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTenantStorageKey,
  createS3PresignedUrl,
  MAX_DOCUMENT_BYTES,
  validateDocumentUploadMeta,
} from './s3-presign';

describe('document validation and S3 SigV4 presigning', () => {
  it('validates allowed MIME types, file sizes, and sanitizes filenames', () => {
    const ok = validateDocumentUploadMeta({
      fileName: 'marksheet final (1).pdf',
      mimeType: 'application/pdf',
      sizeBytes: 250_000,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.safeFileName, 'marksheet_final__1_.pdf');
    }

    assert.equal(
      validateDocumentUploadMeta({
        fileName: 'payload.exe',
        mimeType: 'application/x-msdownload',
        sizeBytes: 1000,
      }).ok,
      false,
    );

    assert.equal(
      validateDocumentUploadMeta({
        fileName: 'huge.pdf',
        mimeType: 'application/pdf',
        sizeBytes: MAX_DOCUMENT_BYTES + 1,
      }).ok,
      false,
    );
  });

  it('builds tenant-prefixed storage keys and signs short-lived URLs without leaking secrets', () => {
    const key = buildTenantStorageKey('tenant-123', 'id_card.png');
    assert.ok(key.startsWith('tenants/tenant-123/documents/'));
    assert.ok(key.endsWith('-id_card.png'));

    const url = createS3PresignedUrl({
      method: 'PUT',
      endpoint: 'http://localhost:9000',
      region: 'ap-south-1',
      bucket: 'ckmos-local',
      key,
      accessKeyId: 'test-access-key',
      secretAccessKey: 'super-secret-never-leak',
      expiresSec: 300,
      now: new Date('2026-12-29T12:00:00.000Z'),
    });

    assert.ok(url.includes('X-Amz-Algorithm=AWS4-HMAC-SHA256'));
    assert.ok(url.includes('X-Amz-Expires=300'));
    assert.ok(url.includes('X-Amz-Signature='));
    assert.equal(url.includes('super-secret-never-leak'), false);
  });
});
