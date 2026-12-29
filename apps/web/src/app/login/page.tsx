'use client';

import React from 'react';
import Link from 'next/link';

const PORTALS = [
  {
    href: '/login/admin',
    label: 'ADMIN',
    title: 'Administrator',
    desc: 'Full ERP access: overview, students, finance ledger, exams, workflows, approvals, reports, webhooks & audit log.',
    bg: 'var(--ink)',
    color: 'var(--white)',
    border: '1px solid var(--ink)',
  },
  {
    href: '/login/faculty',
    label: 'FACULTY',
    title: 'Faculty / Teacher',
    desc: 'Teaching workspace: timetable, student directory, batch attendance, marks entry, leave requests, reports & notices.',
    bg: 'var(--mint)',
    color: 'var(--ink)',
    border: 'var(--border)',
  },
  {
    href: '/login/student',
    label: 'STUDENT',
    title: 'Student',
    desc: 'Personal portal only: your attendance, weekly schedule, fee status, notices & read-only campus assistant.',
    bg: 'var(--yellow)',
    color: 'var(--ink)',
    border: 'var(--border)',
  },
];

export default function LoginChooserPage() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '32px 16px',
      }}
    >
      <section style={{ width: '100%', maxWidth: 960, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="ck-brand-mark" aria-hidden="true">CK</div>
            <span className="ck-brand-name">CKMOS</span>
          </div>
          <span className="ck-label">Role-Based Campus Sign In</span>
        </div>

        <div>
          <h1 className="ck-headline" style={{ margin: 0 }}>
            Choose your portal.
          </h1>
          <p className="ck-card-context" style={{ marginTop: 8, maxWidth: 580 }}>
            Administrators, faculty members, and students sign in through separate portals with strictly enforced permissions on both the interface and API.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: 20,
          }}
        >
          {PORTALS.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              style={{
                background: p.bg,
                color: p.color,
                border: p.border,
                borderRadius: 'var(--radius-lg)',
                padding: 28,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 24,
                minHeight: 230,
                boxShadow: 'var(--shadow)',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span className="ck-label" style={{ opacity: 0.78 }}>{p.label}</span>
                <h2 style={{ margin: 0, fontSize: '1.65rem', letterSpacing: '-0.025em' }}>
                  {p.title}
                </h2>
                <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.5, opacity: 0.85 }}>
                  {p.desc}
                </p>
              </div>
              <span className="ck-meta" style={{ fontWeight: 600 }}>
                Sign in →
              </span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
