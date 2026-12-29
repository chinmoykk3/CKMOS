'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

type NavRole = 'SUPER_ADMIN' | 'FACULTY' | 'STUDENT';

interface NavItem {
  href: string;
  label: string;
  mobileLabel: string;
  roles: NavRole[];
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Overview', mobileLabel: 'Home', roles: ['SUPER_ADMIN'] },
  { href: '/faculty', label: 'Faculty', mobileLabel: 'Staff', roles: ['SUPER_ADMIN', 'FACULTY'] },
  { href: '/portal', label: 'Student Portal', mobileLabel: 'Portal', roles: ['SUPER_ADMIN', 'STUDENT'] },
  { href: '/students', label: 'Students', mobileLabel: 'Students', roles: ['SUPER_ADMIN', 'FACULTY'] },
  { href: '/attendance', label: 'Attendance', mobileLabel: 'Attend', roles: ['SUPER_ADMIN', 'FACULTY'] },
  { href: '/examinations', label: 'Examinations', mobileLabel: 'Exams', roles: ['SUPER_ADMIN', 'FACULTY'] },
  { href: '/finance', label: 'Finance', mobileLabel: 'Fees', roles: ['SUPER_ADMIN'] },
  { href: '/reports', label: 'Reports', mobileLabel: 'Reports', roles: ['SUPER_ADMIN', 'FACULTY'] },
  { href: '/workflows', label: 'Workflow Studio', mobileLabel: 'Flows', roles: ['SUPER_ADMIN'] },
  { href: '/approvals', label: 'Approvals', mobileLabel: 'Inbox', roles: ['SUPER_ADMIN', 'FACULTY'] },
  { href: '/notifications', label: 'Notifications', mobileLabel: 'Alerts', roles: ['SUPER_ADMIN', 'FACULTY', 'STUDENT'] },
  { href: '/assistant', label: 'Assistant', mobileLabel: 'Ask', roles: ['SUPER_ADMIN', 'FACULTY', 'STUDENT'] },
  { href: '/documents', label: 'OCR Review', mobileLabel: 'Docs', roles: ['SUPER_ADMIN'] },
  { href: '/webhooks', label: 'Webhooks', mobileLabel: 'Hooks', roles: ['SUPER_ADMIN'] },
  { href: '/audit', label: 'Audit Log', mobileLabel: 'Audit', roles: ['SUPER_ADMIN'] },
];

const ROLE_LABELS: Record<NavRole, string> = {
  SUPER_ADMIN: 'Admin',
  FACULTY: 'Teacher',
  STUDENT: 'Student',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [viewRole, setViewRole] = useState<NavRole>('SUPER_ADMIN');

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(viewRole));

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
          <div className="ck-label" style={{ opacity: 0.7 }}>Preview Nav Role</div>
          <select
            className="ck-select"
            aria-label="Preview navigation role"
            value={viewRole}
            onChange={(e) => setViewRole(e.target.value as NavRole)}
            style={{ width: '100%', padding: '6px 10px', fontSize: '0.75rem' }}
          >
            {(Object.keys(ROLE_LABELS) as NavRole[]).map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>@ckmos-demo</span>
            <Link href="/login" style={{ textDecoration: 'underline', textUnderlineOffset: 2 }}>
              Sign in
            </Link>
          </div>
        </div>
      </aside>

      <div className="ck-main">
        <header className="ck-topbar">
          <div className="ck-label">CKMOS University ERP</div>
          <div className="ck-meta">Dedicated / Group · INR (₹)</div>
        </header>

        <main style={{ flex: 1 }}>{children}</main>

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
    </div>
  );
}
