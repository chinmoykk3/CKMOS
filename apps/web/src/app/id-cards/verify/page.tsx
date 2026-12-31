'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/Button';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1';

interface VerifyResult {
  valid: boolean;
  expired?: boolean;
  status: string;
  institutionName?: string;
  cardNumber: string;
  holderType?: string;
  holderCode?: string;
  holderName?: string;
  departmentCode?: string;
  designationOrProgramme?: string;
  validUntil?: string;
}

function VerifyInner() {
  const searchParams = useSearchParams();
  const initialCard = searchParams.get('card') ?? '';
  const [cardInput, setCardInput] = useState(initialCard);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verify = useCallback(async (cardNo: string) => {
    const clean = cardNo.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch(`${API_BASE}/id-cards/verify/${encodeURIComponent(clean)}`, {
        cache: 'no-store',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.message || `Verification failed (HTTP ${res.status}).`);
      } else {
        setResult(body as VerifyResult);
      }
    } catch {
      setError('Could not reach the CKMOS verification service.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (initialCard) {
      void verify(initialCard);
    }
  }, [initialCard, verify]);

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
      }}
    >
      <div className="ck-card" style={{ width: '100%', maxWidth: 460, gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="ck-label">CKMOS Campus Security</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.5rem', letterSpacing: '-0.02em' }}>
              ID Card Verification
            </h1>
          </div>
          <Link href="/login" className="ck-btn ck-btn-secondary">
            Sign in
          </Link>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify(cardInput);
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <input
            type="text"
            className="ck-input ck-mono-id"
            placeholder="IDC26-HOD-0001"
            value={cardInput}
            onChange={(e) => setCardInput(e.target.value)}
            required
            style={{ flex: 1 }}
          />
          <Button variant="primary" type="submit" disabled={loading}>
            {loading ? 'Checking…' : 'Verify'}
          </Button>
        </form>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div
            style={{
              border: '2px solid var(--ink)',
              borderRadius: 16,
              padding: 16,
              background: result.valid ? 'var(--mint)' : 'var(--yellow)',
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="ck-label">
                {result.valid ? 'VERIFIED · ACTIVE' : `INVALID · ${result.status}`}
              </span>
              <span className="ck-mono-id" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                {result.cardNumber}
              </span>
            </div>

            {result.holderName ? (
              <>
                <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{result.holderName}</div>
                <div style={{ fontSize: '0.88rem' }}>{result.designationOrProgramme}</div>
                <div
                  className="ck-mono-id"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 6,
                    fontSize: '0.78rem',
                    marginTop: 6,
                    paddingTop: 8,
                    borderTop: '1px solid rgb(23 25 24 / 0.25)',
                  }}
                >
                  <div>ID: {result.holderCode}</div>
                  <div>Dept: {result.departmentCode}</div>
                  <div>Role: {result.holderType}</div>
                  <div>Valid: {result.validUntil}</div>
                </div>
              </>
            ) : (
              <p className="ck-card-context" style={{ margin: 0 }}>
                No ID card matched this number at {result.institutionName || 'this institution'}.
              </p>
            )}
          </div>
        )}

        <p className="ck-meta" style={{ margin: 0, fontSize: '0.74rem', opacity: 0.72 }}>
          Shows minimal non-sensitive verification details only. Email, fees, and academic records remain protected.
        </p>
      </div>
    </main>
  );
}

export default function VerifyIdCardPage() {
  return (
    <Suspense fallback={<main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Loading verifier…</main>}>
      <VerifyInner />
    </Suspense>
  );
}
