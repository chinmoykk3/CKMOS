'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  canAccessRoute,
  PORTAL_HOME,
  type PortalKind,
  useAuth,
} from '@/lib/auth';
import { CommandPalette } from '@/components/CommandPalette';
import { ChangePasswordModal } from '@/components/ChangePasswordModal';

interface NavItem {
  href: string;
  label: string;
  mobileLabel: string;
  portals: PortalKind[];
  hodAllowed?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Overview', mobileLabel: 'Home', portals: ['admin'] },
  { href: '/faculty', label: 'Faculty', mobileLabel: 'Staff', portals: ['admin', 'faculty'] },
  { href: '/timetable', label: 'Timetable', mobileLabel: 'Sched', portals: ['admin', 'faculty', 'student'] },
  { href: '/departments', label: 'Depts & Degrees', mobileLabel: 'Depts', portals: ['admin'] },
  { href: '/id-cards', label: 'ID Cards', mobileLabel: 'ID', portals: ['admin', 'faculty', 'student'] },
  { href: '/portal', label: 'My Portal', mobileLabel: 'Portal', portals: ['student'] },
  { href: '/students', label: 'Students', mobileLabel: 'Students', portals: ['admin', 'faculty'] },
  { href: '/admissions', label: 'Admissions', mobileLabel: 'Admit', portals: ['admin'] },
  { href: '/attendance', label: 'Attendance', mobileLabel: 'Attend', portals: ['admin', 'faculty'] },
  { href: '/examinations', label: 'Examinations', mobileLabel: 'Exams', portals: ['admin', 'faculty'] },
  { href: '/finance', label: 'Finance', mobileLabel: 'Fees', portals: ['admin'] },
  { href: '/reports', label: 'Reports', mobileLabel: 'Reports', portals: ['admin', 'faculty'] },
  { href: '/workflows', label: 'Workflow Studio', mobileLabel: 'Flows', portals: ['admin'] },
  { href: '/approvals', label: 'Approvals', mobileLabel: 'Inbox', portals: ['admin'], hodAllowed: true },
  { href: '/notifications', label: 'Notifications', mobileLabel: 'Alerts', portals: ['admin', 'faculty', 'student'] },
  { href: '/grievances', label: 'Grievances', mobileLabel: 'Help', portals: ['admin', 'faculty', 'student'] },
  { href: '/library', label: 'Library', mobileLabel: 'Books', portals: ['admin', 'faculty', 'student'] },
  { href: '/campus', label: 'Hostel & Bus', mobileLabel: 'Campus', portals: ['admin', 'faculty', 'student'] },
  { href: '/payroll', label: 'HR & Payroll', mobileLabel: 'Pay', portals: ['admin', 'faculty'] },
  { href: '/placements', label: 'Placements', mobileLabel: 'Jobs', portals: ['admin', 'faculty', 'student'] },
  { href: '/calendar', label: 'Calendar', mobileLabel: 'Cal', portals: ['admin', 'faculty', 'student'] },
  { href: '/assignments', label: 'Assignments', mobileLabel: 'LMS', portals: ['admin', 'faculty', 'student'] },
  { href: '/assistant', label: 'Assistant', mobileLabel: 'Ask', portals: ['admin', 'faculty', 'student'] },
  { href: '/documents', label: 'OCR Review', mobileLabel: 'Docs', portals: ['admin'] },
  { href: '/webhooks', label: 'Webhooks', mobileLabel: 'Hooks', portals: ['admin'] },
  { href: '/ops', label: 'System Ops', mobileLabel: 'Ops', portals: ['admin'] },
  { href: '/audit', label: 'Audit Log', mobileLabel: 'Audit', portals: ['admin'] },
];

const PORTAL_BADGE: Record<PortalKind, { label: string; bg: string; ink: string }> = {
  admin: { label: 'ADMIN', bg: 'var(--ink)', ink: 'var(--white)' },
  faculty: { label: 'FACULTY', bg: 'var(--mint)', ink: 'var(--ink)' },
  student: { label: 'STUDENT', bg: 'var(--yellow)', ink: 'var(--ink)' },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, hydrated, clearSession } = useAuth();
  const [pwOpen, setPwOpen] = useState(false);
  const [pwTab, setPwTab] = useState<'self' | 'admin'>('self');

  useEffect(() => {
    if (hydrated && !session) {
      router.replace('/login');
    }
  }, [hydrated, session, router]);

  function handleLogout() {
    clearSession();
    router.replace('/login');
  }

  if (!hydrated || !session) {
    return (
      <main
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
        }}
      >
        <div className="ck-card" style={{ width: '100%', maxWidth: 380, textAlign: 'center', gap: 12 }}>
          <div className="ck-label">CKMOS University ERP</div>
          <p className="ck-card-context" style={{ margin: 0 }}>
            Checking your session…
          </p>
          <Link href="/login" className="ck-btn ck-btn-secondary">
            Go to sign in
          </Link>
        </div>
      </main>
    );
  }

  const portal = session.portal;
  const isSuperAdmin = Boolean(portal === 'admin' && session.user.roles?.includes('SUPER_ADMIN'));
  const isHod = portal === 'faculty' && Boolean(session.user.isHod || session.user.roles?.includes('HOD'));
  const badge = isHod
    ? { label: `HOD${session.user.departmentCode ? ` · ${session.user.departmentCode}` : ''}`, bg: 'var(--ink)', ink: 'var(--mint)' }
    : PORTAL_BADGE[portal];
  const visibleItems = NAV_ITEMS.filter(
    (item) => item.portals.includes(portal) || (isHod && item.hodAllowed),
  );
  const allowed = canAccessRoute(portal, pathname, isHod);

  return (
    <div className="ck-shell">
      <aside className="ck-sidebar" aria-label="Primary navigation">
        <div className="ck-brand">
          <div className="ck-brand-mark" aria-hidden="true">CK</div>
          <span className="ck-brand-name">CKMOS</span>
        </div>

        <nav className="ck-nav" style={{ overflowY: 'auto' }}>
          {visibleItems.map((item) => {
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="ck-nav-link"
                data-active={active ? 'true' : 'false'}
              >
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="ck-sidebar-footer" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span
              className="ck-label"
              style={{
                background: badge.bg,
                color: badge.ink,
                padding: '3px 8px',
                borderRadius: 999,
                fontSize: '0.62rem',
              }}
            >
              {badge.label}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  setPwTab('self');
                  setPwOpen(true);
                }}
                className="ck-meta"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  textUnderlineOffset: 2,
                  fontSize: '0.72rem',
                  color: 'var(--ink)',
                }}
              >
                Password
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="ck-meta"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  textUnderlineOffset: 2,
                  fontSize: '0.72rem',
                  color: 'var(--ink)',
                }}
              >
                Sign out
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontWeight: 600, fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {session.user.displayName}
            </span>
            <span className="ck-meta" style={{ fontSize: '0.7rem', opacity: 0.72, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {session.user.email}
            </span>
          </div>
        </div>
      </aside>

      <div className="ck-main">
        <header className="ck-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="ck-label">CKMOS University ERP</span>
            <span
              className="ck-label"
              style={{
                background: badge.bg,
                color: badge.ink,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: '0.6rem',
              }}
            >
              {badge.label}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <CommandPalette
              routes={visibleItems.map((item) => ({ href: item.href, label: item.label }))}
              portal={portal}
              isHod={isHod}
              onLogout={handleLogout}
              onOpenPassword={(tab) => {
                setPwTab(tab);
                setPwOpen(true);
              }}
            />
            <span className="ck-meta">@{session.tenantSlug} · INR (₹)</span>
          </div>
        </header>

        <main style={{ flex: 1 }}>
          {allowed ? (
            children
          ) : (
            <div className="ck-bento-wrap">
              <section className="ck-card" style={{ maxWidth: 540, gap: 14 }}>
                <span className="ck-label">Access Restricted</span>
                <h1 className="ck-headline" style={{ margin: 0, fontSize: '2rem' }}>
                  Not available for {badge.label.toLowerCase()} accounts.
                </h1>
                <p className="ck-card-context" style={{ margin: 0 }}>
                  You are signed in as <strong>{session.user.displayName}</strong> ({badge.label}). This page requires higher institutional permissions and is blocked by the API as well.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Link href={PORTAL_HOME[portal]} className="ck-btn ck-btn-primary">
                    Return to my workspace
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="ck-btn ck-btn-secondary"
                  >
                    Switch account
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>

        <nav className="ck-mobile-nav" aria-label="Mobile navigation">
          {visibleItems.map((item) => {
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-active={active ? 'true' : 'false'}
              >
                {item.mobileLabel}
              </Link>
            );
          })}
        </nav>
      </div>
      <ChangePasswordModal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        userEmail={session.user.email}
        isSuperAdmin={isSuperAdmin}
        initialTab={pwTab}
      />
    </div>
  );
}
