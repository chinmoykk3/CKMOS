'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/Button';
import { type PortalKind, useAuth } from '@/lib/auth';
import { startOidcPkceLogin } from '@/lib/pkce';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1';

interface PortalMeta {
  badge: string;
  headline: string;
  subtitle: string;
  identifierLabel: string;
  identifierPlaceholder: string;
  accentBg: string;
  accentInk: string;
  allowedSummary: string;
}

const PORTAL_META: Record<PortalKind, PortalMeta> = {
  admin: {
    badge: 'ADMIN PORTAL',
    headline: 'Administration sign in.',
    subtitle: 'Full campus control for Super Admin, Registrar, and Operations leadership.',
    identifierLabel: 'Administrator email',
    identifierPlaceholder: 'admin@ckmos.local',
    accentBg: 'var(--ink)',
    accentInk: 'var(--white)',
    allowedSummary: 'Overview, students, finance, exams, workflows, approvals, reports, webhooks & audit log.',
  },
  faculty: {
    badge: 'FACULTY PORTAL',
    headline: 'Faculty sign in.',
    subtitle: 'Teaching workspace for attendance, marks entry, timetable, and leave requests.',
    identifierLabel: 'Faculty email',
    identifierPlaceholder: 'faculty@ckmos.edu',
    accentBg: 'var(--mint)',
    accentInk: 'var(--ink)',
    allowedSummary: 'Faculty workspace, students directory, attendance, exams & marks, approvals, reports, notices & assistant.',
  },
  student: {
    badge: 'STUDENT PORTAL',
    headline: 'Student sign in.',
    subtitle: 'Personal view of your attendance, timetable, fee balance, and notices.',
    identifierLabel: 'Student email or registration no.',
    identifierPlaceholder: 'stu0001@ckmos.edu or CKMOS-2026-0001',
    accentBg: 'var(--yellow)',
    accentInk: 'var(--ink)',
    allowedSummary: 'Your own profile & fees, weekly timetable, notices, and read-only campus assistant only.',
  },
};

interface DemoAccountsResponse {
  enabled: boolean;
  admin: { email: string; label: string; requiresPassword?: boolean } | null;
  faculty: { email: string; label: string; code: string; requiresPassword?: boolean } | null;
  student: { email: string; registrationNumber: string; label: string; requiresPassword?: boolean } | null;
}

export function RoleLoginCard({ portal }: { portal: PortalKind }) {
  const router = useRouter();
  const { setSession } = useAuth();
  const meta = PORTAL_META[portal];

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState<DemoAccountsResponse | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`${API_BASE}/auth/demo-accounts`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DemoAccountsResponse | null) => {
        if (active && data?.enabled) setDemo(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const demoSuggestion =
    portal === 'admin'
      ? demo?.admin
        ? {
            value: demo.admin.email,
            hint: `${demo.admin.label} · ${demo.admin.email}`,
            requiresPassword: Boolean(demo.admin.requiresPassword),
          }
        : null
      : portal === 'faculty'
        ? demo?.faculty
          ? {
              value: demo.faculty.email,
              hint: `${demo.faculty.label} · ${demo.faculty.email}`,
              requiresPassword: Boolean(demo.faculty.requiresPassword),
            }
          : null
        : demo?.student
          ? {
              value: demo.student.email,
              hint: `${demo.student.label} · ${demo.student.registrationNumber}`,
              requiresPassword: Boolean(demo.student.requiresPassword),
            }
          : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim()) {
      setError(`Enter your ${meta.identifierLabel.toLowerCase()}.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portal,
          identifier: identifier.trim(),
          password: password || undefined,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.message || `Sign-in failed (HTTP ${res.status}).`);
        return;
      }
      setSession({
        token: body.token,
        portal: body.portal,
        user: body.user,
        tenantSlug: body.tenantSlug,
      });
      router.push(body.redirectTo || '/');
    } catch {
      setError('Could not reach CKMOS API at localhost:4000. Verify the API server is running.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSsoClick() {
    setError(null);
    try {
      await startOidcPkceLogin(portal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start University SSO sign-in.');
    }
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
      <section className="ck-card" style={{ width: '100%', maxWidth: 460, gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Link href="/login" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="ck-brand-mark" aria-hidden="true">CK</div>
            <span className="ck-brand-name">CKMOS</span>
          </Link>
          <span
            className="ck-label"
            style={{
              background: meta.accentBg,
              color: meta.accentInk,
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: '0.65rem',
            }}
          >
            {meta.badge}
          </span>
        </div>

        <div>
          <h1 style={{ margin: 0, fontSize: '1.85rem', letterSpacing: '-0.03em' }}>
            {meta.headline}
          </h1>
          <p className="ck-card-context" style={{ marginTop: 6 }}>
            {meta.subtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor={`login-id-${portal}`} className="ck-label">
              {meta.identifierLabel}
            </label>
            <input
              id={`login-id-${portal}`}
              type="text"
              className="ck-input"
              autoComplete="username"
              placeholder={meta.identifierPlaceholder}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor={`login-pw-${portal}`} className="ck-label">
              Password
            </label>
            <input
              id={`login-pw-${portal}`}
              type="password"
              className="ck-input"
              autoComplete="current-password"
              placeholder={
                demoSuggestion?.requiresPassword
                  ? 'Enter your password'
                  : demo
                    ? 'Optional in local dev mode'
                    : 'Enter your password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required={Boolean(demoSuggestion?.requiresPassword)}
            />
          </div>

          {error && (
            <div className="ck-notice ck-notice-warn" style={{ marginBottom: 0 }} role="alert">
              <span>{error}</span>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            disabled={submitting}
            style={{ width: '100%', padding: '12px 18px' }}
          >
            {submitting ? 'Signing in…' : `Sign in to ${portal} portal`}
          </Button>
        </form>

        {process.env.NEXT_PUBLIC_OIDC_ISSUER_URL && (
          <Button
            type="button"
            variant="secondary"
            onClick={handleSsoClick}
            style={{ width: '100%', padding: '10px 16px' }}
          >
            Continue with University SSO
          </Button>
        )}

        {demoSuggestion && (
          <div
            style={{
              border: 'var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: 12,
              background: 'var(--ivory)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div className="ck-label" style={{ fontSize: '0.625rem' }}>
                Seeded dev account
              </div>
              <div className="ck-meta" style={{ fontSize: '0.75rem', opacity: 0.85, wordBreak: 'break-all' }}>
                {demoSuggestion.hint}
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setIdentifier(demoSuggestion.value);
                setError(null);
              }}
              style={{ padding: '6px 12px', fontSize: '0.75rem' }}
            >
              Autofill
            </Button>
          </div>
        )}

        <div style={{ borderTop: 'var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p className="ck-card-context" style={{ margin: 0, fontSize: '0.8rem' }}>
            <strong>Allowed access:</strong> {meta.allowedSummary}
          </p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Link href="/login" className="ck-meta" style={{ textDecoration: 'underline', textUnderlineOffset: 2 }}>
              ← Choose another portal
            </Link>
            <div style={{ display: 'flex', gap: 10 }}>
              {portal !== 'admin' && (
                <Link href="/login/admin" className="ck-meta" style={{ opacity: 0.75 }}>Admin</Link>
              )}
              {portal !== 'faculty' && (
                <Link href="/login/faculty" className="ck-meta" style={{ opacity: 0.75 }}>Faculty</Link>
              )}
              {portal !== 'student' && (
                <Link href="/login/student" className="ck-meta" style={{ opacity: 0.75 }}>Student</Link>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
