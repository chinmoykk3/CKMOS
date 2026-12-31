'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  fetchPlacementsSnapshot,
  postPlacementsJson,
  type PlacementApplicationView,
  type PlacementDriveView,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

function stageBadge(status: string): string {
  if (status === 'ACCEPTED' || status === 'OFFERED' || status === 'OPEN') return 'ck-badge ck-badge-mint';
  if (status === 'SHORTLISTED' || status === 'APPLIED') return 'ck-badge ck-badge-yellow';
  return 'ck-badge';
}

export default function PlacementsPage() {
  const { session } = useAuth();
  const isAdmin = session?.portal === 'admin';
  const isStudent = session?.portal === 'student';

  const [drives, setDrives] = useState<PlacementDriveView[]>([]);
  const [applications, setApplications] = useState<PlacementApplicationView[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin: create drive
  const [companyName, setCompanyName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [location, setLocation] = useState('Bengaluru');
  const [packagePaise, setPackagePaise] = useState('120000000'); // ₹12,00,000
  const [deptsRaw, setDeptsRaw] = useState('');
  const [driveDate, setDriveDate] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchPlacementsSnapshot();
    if (res.ok) {
      setDrives(res.drives);
      setApplications(res.applications);
    } else setError(res.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateDrive(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const eligibleDepts = deptsRaw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const res = await postPlacementsJson('drives', {
      companyName,
      roleTitle,
      location,
      packagePaise,
      eligibleDepts,
      driveDate,
    });
    setSaving(false);
    if (res.ok) {
      setCompanyName('');
      setRoleTitle('');
      setDeptsRaw('');
      setNotice(`Posted drive ${res.data.driveCode} for ${res.data.companyName}.`);
      await load();
    } else setError(res.error);
  }

  async function handleApply(driveId: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postPlacementsJson(`drives/${encodeURIComponent(driveId)}/apply`, {});
    setSaving(false);
    if (res.ok) {
      setNotice(`Applied to drive ${res.data.driveCode}.`);
      await load();
    } else setError(res.error);
  }

  async function handleTransition(id: string, status: PlacementApplicationView['status'], offerPaise?: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postPlacementsJson(`applications/${encodeURIComponent(id)}/transition`, {
      status,
      ...(offerPaise ? { offerPaise } : {}),
    });
    setSaving(false);
    if (res.ok) {
      setNotice(`Application moved to ${res.data.status}.`);
      await load();
    } else setError(res.error);
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div style={{ marginBottom: 14 }}>
          <div className="ck-label">
            Career Services · {isAdmin ? 'Placement Console' : isStudent ? 'Drives & My Offers' : 'Department Placement Overview'}
          </div>
          <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
            Placements &amp; Alumni Drives
          </h1>
        </div>

        {notice && <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status"><span>{notice}</span></div>}
        {error && <div className="ck-notice ck-notice-warn" role="alert"><span>{error}</span></div>}

        {isAdmin && (
          <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
            <div className="ck-label">Post Employer Drive</div>
            <form onSubmit={(e) => void handleCreateDrive(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input className="ck-input" placeholder="Company" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required style={{ minWidth: 150 }} />
              <input className="ck-input" placeholder="Role title" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} required style={{ minWidth: 150 }} />
              <input className="ck-input" placeholder="Location" value={location} onChange={(e) => setLocation(e.target.value)} style={{ width: 120 }} />
              <input className="ck-input ck-mono-id" placeholder="CTC paise" value={packagePaise} onChange={(e) => setPackagePaise(e.target.value)} style={{ width: 130 }} />
              <input className="ck-input ck-mono-id" placeholder="Depts (blank=all)" value={deptsRaw} onChange={(e) => setDeptsRaw(e.target.value)} style={{ width: 145 }} />
              <input className="ck-input ck-mono-id" type="date" value={driveDate} onChange={(e) => setDriveDate(e.target.value)} required />
              <Button variant="primary" type="submit" disabled={saving}>Post drive</Button>
            </form>
          </section>
        )}

        <div style={{ display: 'grid', gap: 16 }}>
          <section className="ck-card ck-card-compact">
            <div className="ck-label">Open &amp; Upcoming Drives ({drives.length})</div>
            {loading ? (
              <div className="ck-skeleton" style={{ height: 120, width: '100%' }} />
            ) : drives.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>No placement drives posted yet.</p>
            ) : (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead><tr><th>Company / Role</th><th>Package</th><th>Eligible</th><th>Date</th><th>Status</th>{isStudent && <th>Action</th>}</tr></thead>
                  <tbody>
                    {drives.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{d.companyName} — {d.roleTitle}</div>
                          <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>{d.driveCode} · {d.location}</div>
                        </td>
                        <td className="ck-mono-id">{d.displayPackage}</td>
                        <td className="ck-mono-id">{d.eligibleDepts.length ? d.eligibleDepts.join(', ') : 'ALL'}</td>
                        <td className="ck-mono-id">{d.driveDate}</td>
                        <td><span className={stageBadge(d.status)}>{d.status}</span></td>
                        {isStudent && (
                          <td>
                            {d.status === 'OPEN' ? (
                              <Button variant="primary" disabled={saving} onClick={() => void handleApply(d.id)}>
                                Apply
                              </Button>
                            ) : '—'}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="ck-card ck-card-compact">
            <div className="ck-label">{isStudent ? 'My Applications & Offers' : 'Applications Pipeline'} ({applications.length})</div>
            {applications.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>No applications recorded yet.</p>
            ) : (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead><tr><th>Candidate</th><th>Drive</th><th>Offer</th><th>Stage</th><th>Action</th></tr></thead>
                  <tbody>
                    {applications.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{a.studentName}</div>
                          <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>{a.studentEmail}</div>
                        </td>
                        <td>{a.companyName} · {a.roleTitle}</td>
                        <td className="ck-mono-id">{a.displayOffer ?? '—'}</td>
                        <td><span className={stageBadge(a.status)}>{a.status}</span></td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {isAdmin && a.status === 'APPLIED' && (
                              <Button variant="secondary" disabled={saving} onClick={() => void handleTransition(a.id, 'SHORTLISTED')}>
                                Shortlist
                              </Button>
                            )}
                            {isAdmin && (a.status === 'APPLIED' || a.status === 'SHORTLISTED') && (
                              <Button variant="primary" disabled={saving} onClick={() => void handleTransition(a.id, 'OFFERED', drives.find((d) => d.id === a.driveId)?.packagePaise)}>
                                Offer
                              </Button>
                            )}
                            {isStudent && a.status === 'OFFERED' && (
                              <>
                                <Button variant="primary" disabled={saving} onClick={() => void handleTransition(a.id, 'ACCEPTED')}>
                                  Accept
                                </Button>
                                <Button variant="secondary" disabled={saving} onClick={() => void handleTransition(a.id, 'REJECTED')}>
                                  Decline
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
