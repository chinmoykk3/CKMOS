'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', mobileLabel: 'Home' },
  { href: '/faculty', label: 'Faculty', mobileLabel: 'Staff' },
  { href: '/students', label: 'Students', mobileLabel: 'Students' },
  { href: '/attendance', label: 'Attendance', mobileLabel: 'Attend' },
  { href: '/examinations', label: 'Examinations', mobileLabel: 'Exams' },
  { href: '/finance', label: 'Finance', mobileLabel: 'Fees' },
  { href: '/workflows', label: 'Workflow Studio', mobileLabel: 'Flows' },
  { href: '/approvals', label: 'Approvals', mobileLabel: 'Inbox' },
  { href: '/notifications', label: 'Notifications', mobileLabel: 'Alerts' },
  { href: '/assistant', label: 'Assistant', mobileLabel: 'Ask' },
  { href: '/documents', label: 'OCR Review', mobileLabel: 'Docs' },
  { href: '/webhooks', label: 'Webhooks', mobileLabel: 'Hooks' },
  { href: '/audit', label: 'Audit Log', mobileLabel: 'Audit' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="ck-shell">
      <aside className="ck-sidebar" aria-label="Primary navigation">
        <div className="ck-brand">
          <div className="ck-brand-mark" aria-hidden="true">CK</div>
          <span className="ck-brand-name">CKMOS</span>
        </div>

        <nav className="ck-nav">
          {NAV_ITEMS.map((item) => {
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

        <div className="ck-sidebar-footer">
          <div>@ckmos-demo</div>
          <div>Role: Super Admin</div>
        </div>
      </aside>

      <div className="ck-main">
        <header className="ck-topbar">
          <div className="ck-label">CKMOS University ERP</div>
          <div className="ck-meta">Dedicated / Group · INR (₹)</div>
        </header>

        <main style={{ flex: 1 }}>{children}</main>

        <nav className="ck-mobile-nav" aria-label="Mobile navigation">
          {NAV_ITEMS.map((item) => {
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
