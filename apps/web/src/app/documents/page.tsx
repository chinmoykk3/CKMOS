'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import {
  fetchDocuments,
  fetchDownloadUrlApi,
  requestUploadUrlApi,
  runOcrReviewApi,
  verifyDocumentSignatureApi,
  type DocumentMetaView,
  type OcrReviewResponseView,
} from '@/lib/api';

const SAMPLE_EXTRACTED = JSON.stringify(
  {
    fullName: { value: 'Aarav Sharma', confidence: 0.98 },
    dob: { value: '2006-04-12', confidence: 0.72 },
    boardScore: { value: '92%', confidence: 0.95 },
  },
  null,
  2,
);

const SAMPLE_SUBMITTED = JSON.stringify(
  {
    fullName: 'Aarav Sharma',
    dob: '2006-04-12',
    boardScore: '95%',
  },
  null,
  2,
);

export default function DocumentsPage() {
  const { toast } = useFeedback();
  const [documentId, setDocumentId] = useState('doc-adm-1042');
  const [extractedJson, setExtractedJson] = useState(SAMPLE_EXTRACTED);
  const [submittedJson, setSubmittedJson] = useState(SAMPLE_SUBMITTED);
  const [threshold, setThreshold] = useState('0.90');
  const [result, setResult] = useState<OcrReviewResponseView | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // S3 / MinIO document metadata state
  const [docs, setDocs] = useState<DocumentMetaView[]>([]);
  const [fileName, setFileName] = useState('admission-marksheet.pdf');
  const [mimeType, setMimeType] = useState('application/pdf');
  const [sizeBytes, setSizeBytes] = useState('245760');
  const [classification, setClassification] = useState('CONFIDENTIAL');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [signedNotice, setSignedNotice] = useState<{ label: string; url: string; expiresInSec: number; isDownload?: boolean } | null>(null);
  const [issuingUrl, setIssuingUrl] = useState(false);

  async function computeSha256Hex(file: File): Promise<string | undefined> {
    if (typeof window === 'undefined' || !window.crypto?.subtle) return undefined;
    const buf = await file.arrayBuffer();
    const digest = await window.crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  async function readHeaderBase64(file: File): Promise<string> {
    const slice = file.slice(0, 256);
    const bytes = new Uint8Array(await slice.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    if (!file) return;
    setFileName(file.name);
    if (file.type) setMimeType(file.type);
    setSizeBytes(String(file.size));
    setError(null);
  }

  const loadDocs = useCallback(async () => {
    const res = await fetchDocuments();
    if (res.ok) setDocs(res.data.data);
  }, []);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  async function handleRequestUploadUrl(e: React.FormEvent) {
    e.preventDefault();
    setIssuingUrl(true);
    setError(null);
    setSignedNotice(null);

    const checksumSha256 = selectedFile ? await computeSha256Hex(selectedFile) : undefined;
    const res = await requestUploadUrlApi({
      fileName: fileName.trim(),
      mimeType,
      sizeBytes: Number(sizeBytes) || 0,
      classification,
      checksumSha256,
    });
    if (!res.ok) {
      setError(res.error);
      setIssuingUrl(false);
      return;
    }

    if (selectedFile) {
      // Verify file magic-byte signature BEFORE uploading bytes to object storage
      const headerBase64 = await readHeaderBase64(selectedFile);
      const sigRes = await verifyDocumentSignatureApi(res.data.documentId, headerBase64);
      if (sigRes.ok && !sigRes.data.safe) {
        const flagList = sigRes.data.flags.join(', ') || 'INVALID_SIGNATURE';
        setError(
          `Upload blocked & quarantined: "${selectedFile.name}" failed magic-byte inspection (${flagList}).`,
        );
        toast(
          `Blocked ${selectedFile.name} (${flagList}).`,
          'error',
          'File quarantined',
        );
        setSelectedFile(null);
        await loadDocs();
        setIssuingUrl(false);
        return;
      }

      try {
        const putRes = await fetch(res.data.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': selectedFile.type || mimeType },
          body: selectedFile,
        });
        if (!putRes.ok) {
          setError(`Presigned URL issued, but object upload failed (HTTP ${putRes.status}). Check MinIO bucket and CORS settings.`);
        } else {
          const verifiedLabel = sigRes.ok && sigRes.data.safe ? ' · signature CLEAN' : '';
          setSignedNotice({
            label: `Uploaded ${selectedFile.name} to object storage${verifiedLabel} (${res.data.storageKey})`,
            url: res.data.uploadUrl,
            expiresInSec: res.data.expiresInSec,
          });
          setSelectedFile(null);
        }
      } catch {
        setError('Presigned URL issued, but browser PUT to MinIO failed (verify MinIO is running on :9000 and allows CORS from localhost:3000).');
      }
    } else {
      setSignedNotice({
        label: `Presigned PUT URL issued (${res.data.storageKey})`,
        url: res.data.uploadUrl,
        expiresInSec: res.data.expiresInSec,
      });
    }
    await loadDocs();
    setIssuingUrl(false);
  }

  async function handleGetDownloadUrl(doc: DocumentMetaView) {
    setError(null);
    const res = await fetchDownloadUrlApi(doc.id);
    if (res.ok) {
      setSignedNotice({
        label: `Presigned GET URL for ${doc.fileName}`,
        url: res.downloadUrl,
        expiresInSec: res.expiresInSec,
        isDownload: true,
      });
    } else {
      setError(res.error);
    }
  }

  async function handleRunReview() {
    let extracted: Record<string, { value: string; confidence: number }>;
    let submitted: Record<string, string>;
    try {
      extracted = JSON.parse(extractedJson);
      submitted = JSON.parse(submittedJson);
    } catch {
      setError('Both JSON inputs must be valid JSON objects.');
      return;
    }

    setLoading(true);
    setError(null);
    const res = await runOcrReviewApi({
      documentId: documentId.trim() || 'doc-unknown',
      extractedFields: extracted,
      submittedForm: submitted,
      confidenceThreshold: Number(threshold) || 0.9,
    });
    if (res.ok) {
      setResult(res.data);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div className="ck-label">Documents · Human-In-The-Loop OCR</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              OCR review queue
            </h1>
          </div>
          <Button
            variant="primary"
            disabled={loading}
            onClick={() => void handleRunReview()}
          >
            {loading ? 'Comparing…' : 'Run comparison'}
          </Button>
        </div>

        <p className="ck-card-context" style={{ marginBottom: 16 }}>
          OCR assists authorized reviewers — low confidence or form mismatches are flagged in yellow for manual confirmation. Consequential decisions are <strong>never auto-rejected</strong>.
        </p>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleRequestUploadUrl} className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
          <div className="ck-label">Object Storage Documents (Direct S3 / MinIO Upload + SHA-256)</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              aria-label="Choose document to upload"
              onChange={handleFilePicked}
              className="ck-meta"
            />
            {selectedFile && (
              <span className="ck-badge ck-badge-mint">
                Ready: {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
              </span>
            )}
          </div>
          <div className="ck-filter-bar" style={{ marginBottom: docs.length > 0 ? 10 : 0 }}>
            <input
              type="text"
              className="ck-input"
              aria-label="File name"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="marksheet.pdf"
            />
            <select
              className="ck-select"
              aria-label="MIME type"
              value={mimeType}
              onChange={(e) => setMimeType(e.target.value)}
            >
              <option value="application/pdf">application/pdf</option>
              <option value="image/png">image/png</option>
              <option value="image/jpeg">image/jpeg</option>
              <option value="image/webp">image/webp</option>
            </select>
            <input
              type="number"
              className="ck-input"
              aria-label="File size in bytes"
              min={1}
              max={10485760}
              value={sizeBytes}
              onChange={(e) => setSizeBytes(e.target.value)}
              style={{ width: 130 }}
            />
            <select
              className="ck-select"
              aria-label="Classification"
              value={classification}
              onChange={(e) => setClassification(e.target.value)}
            >
              <option value="CONFIDENTIAL">CONFIDENTIAL</option>
              <option value="INTERNAL">INTERNAL</option>
              <option value="RESTRICTED">RESTRICTED</option>
              <option value="PUBLIC">PUBLIC</option>
            </select>
            <Button type="submit" variant="primary" disabled={issuingUrl}>
              {issuingUrl ? (selectedFile ? 'Uploading…' : 'Signing…') : (selectedFile ? 'Upload file' : 'Issue upload URL')}
            </Button>
          </div>

          {signedNotice && (
            <div className="ck-notice" style={{ background: 'var(--mint)', marginBottom: 10 }} role="status">
              <div style={{ minWidth: 0 }}>
                <strong>{signedNotice.label}</strong> (expires in {signedNotice.expiresInSec}s)
                {signedNotice.isDownload && (
                  <div style={{ marginTop: 6 }}>
                    <a
                      href={signedNotice.url}
                      target="_blank"
                      rel="noreferrer"
                      className="ck-btn ck-btn-secondary"
                    >
                      Open downloaded file
                    </a>
                  </div>
                )}
                <div className="ck-mono-id" style={{ marginTop: 4, wordBreak: 'break-all', fontSize: '0.72rem' }}>
                  {signedNotice.url}
                </div>
              </div>
            </div>
          )}

          {docs.length > 0 && (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Type</th>
                    <th className="num">Size</th>
                    <th>Class</th>
                    <th>Scan</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((doc) => (
                    <tr key={doc.id}>
                      <td className="ck-mono-id">{doc.fileName}</td>
                      <td className="ck-mono-id">{doc.mimeType}</td>
                      <td className="num">{Math.round(doc.sizeBytes / 1024)} KB</td>
                      <td>
                        <span className="ck-badge">{doc.classification}</span>
                      </td>
                      <td>
                        <span
                          className={
                            doc.scanStatus === 'CLEAN'
                              ? 'ck-badge ck-badge-mint'
                              : doc.scanStatus === 'QUARANTINED'
                                ? 'ck-badge ck-badge-yellow'
                                : 'ck-badge'
                          }
                          style={
                            doc.scanStatus === 'QUARANTINED'
                              ? { borderColor: 'var(--ink)', fontWeight: 700 }
                              : undefined
                          }
                        >
                          {doc.scanStatus}
                        </span>
                      </td>
                      <td>
                        <Button
                          variant="secondary"
                          onClick={() => void handleGetDownloadUrl(doc)}
                        >
                          Download URL
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </form>

        <div className="ck-bento" style={{ marginBottom: 18 }}>
          <section className="ck-card ck-card-compact col-6">
            <div className="ck-label">Extracted OCR Fields (JSON)</div>
            <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
              <input
                type="text"
                className="ck-input"
                aria-label="Document ID"
                value={documentId}
                onChange={(e) => setDocumentId(e.target.value)}
                placeholder="Document ID"
              />
              <input
                type="number"
                step="0.05"
                min={0}
                max={1}
                className="ck-input"
                aria-label="Confidence threshold"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                style={{ width: 100 }}
              />
            </div>
            <textarea
              rows={9}
              className="ck-mono-id"
              aria-label="Extracted OCR fields JSON"
              value={extractedJson}
              onChange={(e) => setExtractedJson(e.target.value)}
              style={{
                width: '100%',
                border: 'var(--border)',
                borderRadius: 12,
                padding: 12,
                background: 'var(--ivory)',
                color: 'var(--ink)',
              }}
            />
          </section>

          <section className="ck-card ck-card-compact col-6">
            <div className="ck-label">Submitted Application Form (JSON)</div>
            <textarea
              rows={11}
              className="ck-mono-id"
              aria-label="Submitted form fields JSON"
              value={submittedJson}
              onChange={(e) => setSubmittedJson(e.target.value)}
              style={{
                width: '100%',
                border: 'var(--border)',
                borderRadius: 12,
                padding: 12,
                background: 'var(--ivory)',
                color: 'var(--ink)',
              }}
            />
          </section>
        </div>

        {result && (
          <>
            <div
              className="ck-notice"
              style={{ background: result.has_flags ? 'var(--yellow)' : 'var(--mint)' }}
              role="status"
            >
              <div>
                <strong>{result.decision}</strong> · document{' '}
                <span className="ck-mono-id">{result.document_id}</span> · auto-rejected:{' '}
                <span className="ck-mono-id">{String(result.auto_rejected)}</span>
              </div>
              <span className="ck-badge">
                {result.has_flags ? 'FLAGS FOUND' : 'ALL MATCH'}
              </span>
            </div>

            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Extracted (OCR)</th>
                    <th>Submitted Form</th>
                    <th className="num">Confidence</th>
                    <th>Review Status</th>
                  </tr>
                </thead>
                <tbody>
                  {result.fields.map((f) => (
                    <tr key={f.field_name}>
                      <td className="ck-mono-id">{f.field_name}</td>
                      <td className="ck-mono-id">{f.extracted_value}</td>
                      <td className="ck-mono-id">{f.submitted_value ?? '—'}</td>
                      <td className="num">{(f.confidence * 100).toFixed(0)}%</td>
                      <td>
                        {f.needs_manual_review ? (
                          <span className="ck-badge ck-badge-yellow">
                            Review: {f.review_reason}
                          </span>
                        ) : (
                          <span className="ck-badge ck-badge-mint">Confirmed match</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
