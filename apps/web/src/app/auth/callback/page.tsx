'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PORTAL_HOME, type PortalKind, useAuth } from '@/lib/auth';
import { completeOidcPkceCallback } from '@/lib/pkce';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1';

function resolvePortalFromRoles(roles: string[]): PortalKind {
  if (roles.some((r) => ['SUPER_ADMIN', 'REGISTRAR', 'FINANCE_OFFICER', 'EXAM_CONTROLLER', 'HOD', 'AUDITOR'].includes(r))) {
    return 'admin';
  }
  if (roles.includes('FACULTY')) {
    return 'faculty';
  }
  return 'student';
}

function OidcCallbackInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { setSession } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const errParam = params.get('error');
    const code = params.get('code');
    const state = params.get('state');

    if (errParam) {
      setError(params.get('error_description') || `Identity provider returned error: ${errParam}`);
      return;
    }
    if (!code || !state) {
      setError('Missing authorization code or state from identity provider.');
      return;
    }

    void (async () => {
      try {
        const result = await completeOidcPkceCallback(code, state);
        const meRes = await fetch(`${API_BASE}/identity/me`, {
          headers: { Authorization: `Bearer ${result.tokens.access_token}` },
          cache: 'no-store',
        });
        const me = await meRes.json().catch(() => null);
        if (!meRes.ok || !me?.user) {
          throw new Error(me?.message || `Could not resolve CKMOS account (HTTP ${meRes.status}).`);
        }

        const roles: string[] = Array.isArray(me.roles) ? me.roles : [];
        const resolvedPortal = resolvePortalFromRoles(roles);
        if (resolvedPortal !== result.portal) {
          throw new Error(
            `This account belongs to the ${resolvedPortal} portal. Please sign in at /login/${resolvedPortal}.`,
          );
        }

        if (!active) return;
        setSession({
          token: result.tokens.access_token,
          portal: resolvedPortal,
          user: {
            id: me.user.id,
            email: me.user.email,
            displayName: me.user.displayName,
            roles,
            studentId: me.user.studentId,
          },
          tenantSlug: me.tenantId || 'ckmos',
        });
        router.replace(PORTAL_HOME[resolvedPortal]);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'OIDC callback failed.');
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [params, router, setSession]);

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <section className="ck-card" style={{ width: '100%', maxWidth: 440, gap: 14 }}>
        <div className="ck-label">University SSO · PKCE Callback</div>
        {error ? (
          <>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Sign-in could not finish.</h1>
            <div className="ck-notice ck-notice-warn" role="alert" style={{ marginBottom: 0 }}>
              <span>{error}</span>
            </div>
            <Link href="/login" className="ck-btn ck-btn-primary">
              Back to portal chooser
            </Link>
          </>
        ) : (
          <>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Verifying your session…</h1>
            <p className="ck-card-context" style={{ margin: 0 }}>
              Exchanging your OIDC authorization code with PKCE and loading your role permissions.
            </p>
          </>
        )}
      </section>
    </main>
  );
}

export default function OidcCallbackPage() {
  return (
    <React.Suspense
      fallback={
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
          <div className="ck-card" style={{ maxWidth: 380, width: '100%' }}>
            <div className="ck-label">Completing sign-in…</div>
          </div>
        </main>
      }
    >
      <OidcCallbackInner />
    </React.Suspense>
  );
}
