'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { runOcrReviewApi, type OcrReviewResponseView } from '@/lib/api';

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
  const [documentId, setDocumentId] = useState('doc-adm-1042');
  const [extractedJson, setExtractedJson] = useState(SAMPLE_EXTRACTED);
  const [submittedJson, setSubmittedJson] = useState(SAMPLE_SUBMITTED);
  const [threshold, setThreshold] = useState('0.90');
  const [result, setResult] = useState<OcrReviewResponseView | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
