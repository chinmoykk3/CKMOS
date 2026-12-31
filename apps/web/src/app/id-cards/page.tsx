'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { IdCardMatrix } from '@/components/IdCardMatrix';
import {
  bulkPublishIdCardsApi,
  fetchIdCards,
  fetchStaff,
  fetchStudents,
  fetchUnpublishedIdCardsSummary,
  issueIdCardApi,
  revokeIdCardApi,
  type BulkPublishIdCardsResult,
  type IdCardView,
  type UnpublishedIdCardsSummary,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

function rolePalette(holderType: IdCardView['holderType']): { band: string; text: string } {
  if (holderType === 'STUDENT') return { band: 'var(--yellow)', text: 'var(--ink)' };
  if (holderType === 'FACULTY') return { band: 'var(--mint)', text: 'var(--ink)' };
  return { band: 'var(--ink)', text: 'var(--white)' };
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'CK';
}

function PrintableIdCard({
  card,
  institutionName,
}: {
  card: IdCardView;
  institutionName: string;
}) {
  const palette = rolePalette(card.holderType);
  return (
    <div
      className="ck-print-id-card"
      style={{
        width: '100%',
        maxWidth: 360,
        borderRadius: 20,
        border: '2px solid var(--ink)',
        background: 'var(--white)',
        overflow: 'hidden',
        boxShadow: 'var(--shadow)',
        fontFamily: 'var(--font-head)',
      }}
    >
      <div
        style={{
          background: palette.band,
          color: palette.text,
          padding: '14px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '2px solid var(--ink)',
        }}
      >
        <div>
          <div style={{ fontSize: '0.68rem', fontFamily: 'var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.85 }}>
            {institutionName}
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: 2 }}>
            {card.holderType} ID CARD
          </div>
        </div>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            border: `2px solid ${palette.text}`,
            display: 'grid',
            placeItems: 'center',
            fontWeight: 700,
            fontSize: '0.85rem',
          }}
        >
          CK
        </div>
      </div>

      <div style={{ padding: '18px 18px 16px', display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div
            aria-hidden="true"
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              border: '2px solid var(--ink)',
              background: palette.band,
              color: palette.text,
              display: 'grid',
              placeItems: 'center',
              fontWeight: 700,
              fontSize: '1.1rem',
              flexShrink: 0,
            }}
          >
            {getInitials(card.holderName)}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '1.18rem', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink)' }}>
              {card.holderName}
            </div>
            <div style={{ fontSize: '0.82rem', opacity: 0.78, marginTop: 2 }}>
              {card.designationOrProgramme}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--ivory)',
            border: 'var(--border)',
          }}
        >
          <div>
            <div className="ck-label" style={{ fontSize: '0.6rem' }}>ALLOTTED ID</div>
            <div className="ck-mono-id" style={{ fontWeight: 700, fontSize: '0.85rem', marginTop: 2 }}>
              {card.holderCode}
            </div>
          </div>
          <div>
            <div className="ck-label" style={{ fontSize: '0.6rem' }}>DEPARTMENT</div>
            <div className="ck-mono-id" style={{ fontWeight: 700, fontSize: '0.85rem', marginTop: 2 }}>
              {card.departmentCode}
            </div>
          </div>
          <div>
            <div className="ck-label" style={{ fontSize: '0.6rem' }}>CARD NO.</div>
            <div className="ck-mono-id" style={{ fontSize: '0.75rem', marginTop: 2 }}>
              {card.cardNumber}
            </div>
          </div>
          <div>
            <div className="ck-label" style={{ fontSize: '0.6rem' }}>VALID UNTIL</div>
            <div className="ck-mono-id" style={{ fontSize: '0.75rem', marginTop: 2 }}>
              {card.validUntil}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            borderTop: '1px dashed var(--grey)',
            paddingTop: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <IdCardMatrix value={`${card.cardNumber}|${card.holderCode}|${card.validUntil}`} size={58} />
            <div>
              <div className="ck-label" style={{ fontSize: '0.58rem' }}>VERIFY CODE</div>
              <div className="ck-mono-id" style={{ fontSize: '0.7rem', marginTop: 2 }}>
                {card.cardNumber}
              </div>
              <div className="ck-meta" style={{ fontSize: '0.65rem', opacity: 0.68 }}>
                /id-cards/verify
              </div>
            </div>
          </div>
          <span
            className={
              card.status === 'ACTIVE'
                ? 'ck-badge ck-badge-mint'
                : 'ck-badge ck-badge-yellow'
            }
          >
            {card.status}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function IdCardsPage() {
  const { session } = useAuth();
  const isAdmin = session?.portal === 'admin';

  const [institutionName, setInstitutionName] = useState('CKMOS University');
  const [cards, setCards] = useState<IdCardView[]>([]);
  const [totalIssued, setTotalIssued] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [holderFilter, setHolderFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [bulkActing, setBulkActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin bulk publish unpublished ID cards state
  const [unpublished, setUnpublished] = useState<UnpublishedIdCardsSummary | null>(null);
  const [bulkRole, setBulkRole] = useState<'ALL' | 'STUDENT' | 'FACULTY' | 'HOD'>('ALL');
  const [bulkDept, setBulkDept] = useState('ALL');
  const [bulkPreview, setBulkPreview] = useState<BulkPublishIdCardsResult | null>(null);

  // Admin quick reissue picker
  const [issueType, setIssueType] = useState<'STUDENT' | 'FACULTY' | 'HOD'>('STUDENT');
  const [issueHolderId, setIssueHolderId] = useState('');
  const [studentChoices, setStudentChoices] = useState<Array<{ id: string; label: string }>>([]);
  const [staffChoices, setStaffChoices] = useState<Array<{ id: string; label: string }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchIdCards({ holderType: holderFilter, q: query });
    if (res.ok) {
      setInstitutionName(res.institutionName);
      setCards(res.data);
      setTotalIssued(res.totalCount);
      setSelectedId((prev) =>
        prev && res.data.some((c) => c.id === prev) ? prev : res.data[0]?.id ?? null,
      );
    } else setError(res.error);
    setLoading(false);
  }, [holderFilter, query]);

  const loadUnpublished = useCallback(async () => {
    if (!isAdmin) return;
    const res = await fetchUnpublishedIdCardsSummary('ALL');
    if (res.ok) {
      setUnpublished(res.data);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadUnpublished();
  }, [loadUnpublished]);

  useEffect(() => {
    if (!isAdmin) return;
    void Promise.all([fetchStudents({ limit: 50 }), fetchStaff({ limit: 50 })]).then(
      ([stRes, sfRes]) => {
        if (stRes.ok) {
          setStudentChoices(
            stRes.data.data.map((s) => ({
              id: s.id,
              label: `${s.fullName} (${s.registrationNumber})`,
            })),
          );
          if (stRes.data.data[0]) setIssueHolderId((prev) => prev || stRes.data.data[0].id);
        }
        if (sfRes.ok) {
          setStaffChoices(
            sfRes.data.data.map((s) => ({
              id: s.id,
              label: `${s.fullName} (${s.employeeCode})`,
            })),
          );
        }
      },
    );
  }, [isAdmin]);

  const activeChoices = issueType === 'STUDENT' ? studentChoices : staffChoices;
  const activeCard = cards.find((c) => c.id === selectedId) ?? null;

  async function handleIssue(e: React.FormEvent) {
    e.preventDefault();
    if (!issueHolderId) return;
    setActing(true);
    setError(null);
    setNotice(null);
    const res = await issueIdCardApi({ holderType: issueType, holderId: issueHolderId });
    setActing(false);
    if (res.ok) {
      setNotice(`Issued ID Card ${res.data.cardNumber} for ${res.data.holderName} (${res.data.holderCode}).`);
      await Promise.all([load(), loadUnpublished()]);
      setSelectedId(res.data.id);
    } else setError(res.error);
  }

  async function handleBulkPublish(dryRun: boolean) {
    setBulkActing(true);
    setError(null);
    setNotice(null);
    const res = await bulkPublishIdCardsApi({
      holderType: bulkRole,
      departmentCode: bulkDept,
      dryRun,
    });
    setBulkActing(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (dryRun) {
      setBulkPreview(res.data);
      setNotice(
        res.data.eligibleCount === 0
          ? 'No unpublished ID cards match this filter.'
          : `Preview ready: ${res.data.eligibleCount} active holder(s) do not have a published ID card yet (${res.data.byRole.students} students, ${res.data.byRole.faculty} faculty, ${res.data.byRole.hods} HODs).`,
      );
      return;
    }
    setBulkPreview(null);
    setNotice(
      res.data.publishedCount === 0
        ? 'All matching active holders already have an active published ID card.'
        : `Published ${res.data.publishedCount} new ID card(s) (${res.data.byRole.students} students, ${res.data.byRole.faculty} faculty, ${res.data.byRole.hods} HODs).`,
    );
    await Promise.all([load(), loadUnpublished()]);
    if (res.data.sampleCards[0]) {
      setSelectedId(res.data.sampleCards[0].id);
    }
  }

  async function handleRevoke(id: string) {
    setActing(true);
    setError(null);
    setNotice(null);
    const res = await revokeIdCardApi(id);
    setActing(false);
    if (res.ok) {
      setNotice('ID card revoked.');
      await Promise.all([load(), loadUnpublished()]);
    } else setError(res.error);
  }

  const bulkScopeBucket =
    bulkDept === 'ALL'
      ? unpublished
      : unpublished?.departments.find((d) => d.code.toUpperCase() === bulkDept.toUpperCase()) ?? null;
  const bulkTargetCount = !bulkScopeBucket
    ? 0
    : bulkRole === 'STUDENT'
      ? bulkScopeBucket.students
      : bulkRole === 'FACULTY'
        ? bulkScopeBucket.faculty
        : bulkRole === 'HOD'
          ? bulkScopeBucket.hods
          : bulkScopeBucket.total;

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div
          className="ck-no-print"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <div className="ck-label">
              Identity &amp; Auto-Allotted IDs · {isAdmin ? 'All Issued Cards' : 'My Digital ID Card'}
            </div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              ID Cards
            </h1>
          </div>
          {activeCard && (
            <Button variant="primary" onClick={() => window.print()}>
              Print ID Card
            </Button>
          )}
        </div>

        {notice && (
          <div className="ck-notice ck-no-print" style={{ background: 'var(--mint)' }} role="status">
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="ck-notice ck-notice-warn ck-no-print" role="alert">
            <span>{error}</span>
          </div>
        )}

        {isAdmin && (
          <section className="ck-card ck-card-compact ck-no-print" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div className="ck-label">Bulk Publish Unpublished ID Cards</div>
                <p className="ck-card-context" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>
                  Automatically finds active Students, Faculty, and HODs who do <strong>not</strong> have an active ID card yet and publishes sequential cards only for them.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className={unpublished && unpublished.total > 0 ? 'ck-badge ck-badge-yellow' : 'ck-badge ck-badge-mint'}>
                  {unpublished ? `${unpublished.total} unpublished` : 'Checking…'}
                </span>
                {unpublished && (
                  <>
                    <span className="ck-badge">STU: {unpublished.students}</span>
                    <span className="ck-badge">FAC: {unpublished.faculty}</span>
                    <span className="ck-badge">HOD: {unpublished.hods}</span>
                  </>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="ck-select"
                aria-label="Filter role for bulk publish"
                value={bulkRole}
                onChange={(e) => {
                  setBulkRole(e.target.value as 'ALL' | 'STUDENT' | 'FACULTY' | 'HOD');
                  setBulkPreview(null);
                }}
              >
                <option value="ALL">All unpublished ({bulkScopeBucket?.total ?? 0})</option>
                <option value="STUDENT">Students only ({bulkScopeBucket?.students ?? 0})</option>
                <option value="FACULTY">Faculty only ({bulkScopeBucket?.faculty ?? 0})</option>
                <option value="HOD">HODs only ({bulkScopeBucket?.hods ?? 0})</option>
              </select>

              <select
                className="ck-select"
                aria-label="Filter department for bulk publish"
                value={bulkDept}
                onChange={(e) => {
                  setBulkDept(e.target.value);
                  setBulkPreview(null);
                }}
              >
                <option value="ALL">All departments</option>
                {unpublished?.departments.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code} — {d.total} unpublished
                  </option>
                ))}
              </select>

              <Button
                variant="secondary"
                disabled={bulkActing || bulkTargetCount === 0}
                onClick={() => void handleBulkPublish(true)}
              >
                Preview (Dry Run)
              </Button>
              <Button
                variant="primary"
                disabled={bulkActing || bulkTargetCount === 0}
                onClick={() => void handleBulkPublish(false)}
              >
                {bulkActing
                  ? 'Publishing…'
                  : bulkTargetCount === 0
                    ? 'All Published'
                    : `Publish ${bulkTargetCount} Missing ID Card${bulkTargetCount === 1 ? '' : 's'}`}
              </Button>
            </div>

            {bulkPreview && bulkPreview.sampleHolders.length > 0 && (
              <div
                style={{
                  border: 'var(--border)',
                  borderRadius: 'var(--radius-md)',
                  padding: 12,
                  background: 'var(--ivory)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div className="ck-label" style={{ fontSize: '0.62rem' }}>
                  Dry-Run Sample (showing {bulkPreview.sampleHolders.length} of {bulkPreview.eligibleCount} unpublished)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 6 }}>
                  {bulkPreview.sampleHolders.map((h) => (
                    <div key={`${h.holderType}-${h.holderCode}`} className="ck-mono-id" style={{ fontSize: '0.72rem' }}>
                      <strong>{h.holderName}</strong> · {h.holderCode} ({h.holderType}, {h.departmentCode})
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {isAdmin && (
          <section className="ck-card ck-card-compact ck-no-print" style={{ marginBottom: 16 }}>
            <div className="ck-label">Issue / Reissue Single ID Card</div>
            <form
              onSubmit={(e) => void handleIssue(e)}
              style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}
            >
              <select
                className="ck-select"
                value={issueType}
                onChange={(e) => {
                  const next = e.target.value as 'STUDENT' | 'FACULTY' | 'HOD';
                  setIssueType(next);
                  const list = next === 'STUDENT' ? studentChoices : staffChoices;
                  setIssueHolderId(list[0]?.id ?? '');
                }}
              >
                <option value="STUDENT">Student</option>
                <option value="FACULTY">Faculty</option>
                <option value="HOD">HOD</option>
              </select>
              <select
                className="ck-select"
                value={issueHolderId}
                onChange={(e) => setIssueHolderId(e.target.value)}
                style={{ minWidth: 260, flex: 1 }}
              >
                {activeChoices.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <Button variant="primary" type="submit" disabled={acting || !issueHolderId}>
                {acting ? 'Issuing…' : 'Issue ID card'}
              </Button>
            </form>
            <span className="ck-meta" style={{ fontSize: '0.75rem', opacity: 0.72 }}>
              Every new Student, Faculty, or HOD automatically receives a sequential ID and an active ID card upon creation. Reissuing marks the old active card as REPLACED.
            </span>
          </section>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 380px)',
            gap: 18,
            alignItems: 'start',
          }}
        >
          <section className="ck-card ck-card-compact ck-no-print">
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div className="ck-label">
                Issued Cards ({totalIssued > cards.length ? `${cards.length} of ${totalIssued}` : totalIssued})
              </div>
              {isAdmin && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <select className="ck-select" value={holderFilter} onChange={(e) => setHolderFilter(e.target.value)}>
                    <option value="ALL">Role: ALL</option>
                    <option value="STUDENT">STUDENT</option>
                    <option value="FACULTY">FACULTY</option>
                    <option value="HOD">HOD</option>
                  </select>
                  <input
                    className="ck-input"
                    type="search"
                    placeholder="Search name / ID / card…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              )}
            </div>
            {loading ? (
              <div className="ck-skeleton" style={{ height: 140, width: '100%' }} />
            ) : cards.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>
                No ID cards issued yet. New students, faculty, and HODs get one automatically — admins can also issue one above.
              </p>
            ) : (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead>
                    <tr>
                      <th>Holder</th>
                      <th>Allotted ID</th>
                      <th>Card No.</th>
                      <th>Role</th>
                      <th>Status</th>
                      {isAdmin && <th>Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {cards.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        style={{
                          cursor: 'pointer',
                          background: c.id === selectedId ? 'var(--ivory)' : undefined,
                        }}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.holderName}</div>
                          <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                            {c.departmentCode} · {c.designationOrProgramme}
                          </div>
                        </td>
                        <td className="ck-mono-id">{c.holderCode}</td>
                        <td className="ck-mono-id">{c.cardNumber}</td>
                        <td className="ck-mono-id">{c.holderType}</td>
                        <td>
                          <span className={c.status === 'ACTIVE' ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>
                            {c.status}
                          </span>
                        </td>
                        {isAdmin && (
                          <td>
                            {c.status === 'ACTIVE' ? (
                              <Button
                                variant="secondary"
                                disabled={acting}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleRevoke(c.id);
                                }}
                              >
                                Revoke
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

          <section style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            {activeCard ? (
              <>
                <PrintableIdCard card={activeCard} institutionName={institutionName} />
                <div className="ck-no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button variant="primary" onClick={() => window.print()}>
                    Print / Save PDF
                  </Button>
                  <Link
                    href={`/id-cards/verify?card=${encodeURIComponent(activeCard.cardNumber)}`}
                    className="ck-btn ck-btn-secondary"
                  >
                    Verify card
                  </Link>
                </div>
              </>
            ) : (
              <div className="ck-card ck-card-compact ck-no-print" style={{ width: '100%' }}>
                <div className="ck-label">Preview</div>
                <p className="ck-card-context" style={{ margin: 0 }}>
                  Select any ID card to preview and print.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
