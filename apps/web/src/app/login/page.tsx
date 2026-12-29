'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/Button';

export default function LoginPage() {
  const [notice, setNotice] = useState<string | null>(null);

  function handleSsoClick() {
    const issuer = process.env.NEXT_PUBLIC_OIDC_ISSUER_URL;
    if (!issuer) {
      setNotice(
        'SSO is running in local dev-bypass mode. Configure NEXT_PUBLIC_OIDC_ISSUER_URL and start Keycloak (pnpm infra:up) to enable live OIDC PKCE sign-in.',
      );
      return;
    }
    window.location.href = `${issuer.replace(/\/$/, '')}/protocol/openid-connect/auth?client_id=ckmos-web&response_type=code&scope=openid%20profile%20email&redirect_uri=${encodeURIComponent(`${window.location.origin}/`)}`;
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '24px 16px',
      }}
    >
      <section className="ck-card" style={{ width: '100%', maxWidth: 440, gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="ck-brand-mark" aria-hidden="true">CK</div>
            <span className="ck-brand-name">CKMOS</span>
          </div>
          <span className="ck-label">University SSO</span>
        </div>

        <div>
          <h1 style={{ margin: 0, fontSize: '1.85rem', letterSpacing: '-0.03em' }}>
            Sign in to campus.
          </h1>
          <p className="ck-card-context" style={{ marginTop: 6 }}>
            Use your institution&apos;s OIDC account (Keycloak or SSO) to access your role-specific workspace.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={handleSsoClick}
          style={{ width: '100%', padding: '12px 18px' }}
        >
          Continue with University SSO
        </Button>

        {notice && (
          <div className="ck-notice ck-notice-warn" style={{ marginBottom: 0 }} role="status">
            <span>{notice}</span>
          </div>
        )}

        <div style={{ borderTop: 'var(--border)', paddingTop: 14 }}>
          <div className="ck-label" style={{ marginBottom: 10 }}>Local Preview Workspaces</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            <Link href="/" className="ck-btn ck-btn-secondary">Admin</Link>
            <Link href="/faculty" className="ck-btn ck-btn-secondary">Teacher</Link>
            <Link href="/portal" className="ck-btn ck-btn-secondary">Student</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
