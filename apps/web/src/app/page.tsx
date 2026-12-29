import React from 'react';
import Link from 'next/link';
import { formatIndianInteger, formatMinorUnits } from '@ckmos/design-tokens';
import { AppShell } from '@/components/AppShell';
import { Heatmap } from '@/components/Heatmap';
import { SegmentBar } from '@/components/SegmentBar';
import { StatCard } from '@/components/StatCard';
import { fetchOverviewSummary } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const result = await fetchOverviewSummary();
  const data = result.ok ? result.data : null;
  const year = data?.year ?? new Date().getFullYear();

  return (
    <AppShell>
      <div className="ck-bento-wrap">
        <div className="ck-hero-header">
          <div className="ck-hero-meta">
            <span className="ck-label">Institution Overview</span>
            <span className="ck-label">{data?.termLabel ?? `${year} In Review`}</span>
          </div>

          <div className="ck-hero-meta">
            <span className="ck-handle-row">
              <span className="ck-avatar" aria-hidden="true">CK</span>
              <span className="ck-meta">@{data?.tenantSlug ?? 'ckmos-demo'}</span>
            </span>
            <Link href="/students" className="ck-btn ck-btn-primary">
              Browse students
            </Link>
          </div>

          <h1 className="ck-headline" style={{ margin: 0 }}>
            Your semester at a glance.
          </h1>
        </div>

        {!result.ok && (
          <div className="ck-notice ck-notice-warn" role="status">
            <div>
              <strong>Live API not connected.</strong> {result.error}
            </div>
            <Link href="/students" className="ck-btn ck-btn-secondary">
              Open directory
            </Link>
          </div>
        )}

        <div className="ck-bento">
          <StatCard
            className="col-8"
            variant="dark"
            size="hero"
            label="Fees Collected"
            value={data ? formatMinorUnits(BigInt(data.feesCollectedPaise), data.currency) : '—'}
            context={
              data
                ? `${formatMinorUnits(BigInt(data.feesPendingPaise), data.currency)} pending settlement · integer minor units`
                : 'Connect PostgreSQL and seed invoices to show verified fee collections.'
            }
          />

          <StatCard
            className="col-4"
            variant="white"
            label="Enrolled Students"
            value={data ? formatIndianInteger(data.enrolledStudents) : '—'}
            context={
              data
                ? `${formatIndianInteger(data.activeFaculty)} active staff · live tenant count`
                : 'Ready for 1,000–5,000+ active student records per tenant.'
            }
          />

          <StatCard
            className="col-4"
            variant="mint"
            label="Attendance Rate"
            value={data ? `${data.attendanceRatePercent.toFixed(1)}%` : '—'}
            context="Weighted term average from denormalized student rollups."
          />

          <StatCard
            className="col-4"
            variant="yellow"
            label="Below Threshold"
            value={data ? formatIndianInteger(data.belowThresholdCount) : '—'}
            context="Students below the institution-configured attendance minimum."
          />

          <StatCard
            className="col-4"
            variant="white"
            label="Pending Approvals"
            value={data ? formatIndianInteger(data.pendingApprovals) : '—'}
            context="Routed tasks awaiting human decision in the approval inbox."
          />

          <Heatmap
            label="Daily Attendance & Activity"
            title="Academic term heatmap"
            points={data?.heatmap ?? []}
          />

          <SegmentBar
            label="Fees by Programme"
            title="Verified collections (top 5 programmes)"
            items={data?.feeByProgramme ?? []}
          />
        </div>

        <footer className="ck-footer-mark">
          CKMOS · {year}
        </footer>
      </div>
    </AppShell>
  );
}
