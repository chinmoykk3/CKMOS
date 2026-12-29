import React from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';

const NODE_PALETTE = [
  'Trigger · Domain Event',
  'Trigger · Schedule',
  'Condition · Threshold Check',
  'Approval · Role Checkpoint',
  'Action · Send Notification',
  'Action · Queue Report',
  'End',
];

export default function WorkflowsPage() {
  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div className="ck-label">Automation · Studio Foundation</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Attendance Warning (Template Preview)
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="ck-badge">Draft v1</span>
            <Button variant="secondary" disabled>Validate</Button>
            <Button variant="secondary" disabled>Test run</Button>
            <Button variant="primary" disabled>Activate</Button>
          </div>
        </div>

        <div className="ck-notice">
          <span>
            Phase 3 workflow execution (BullMQ + React Flow editor + outbox router) is queued next after Phase 1 &amp; Phase 2 foundations are verified.
          </span>
        </div>

        <div className="ck-studio-grid">
          <aside className="ck-card ck-card-compact" style={{ justifyContent: 'flex-start' }}>
            <div className="ck-label">Node Palette</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {NODE_PALETTE.map((node) => (
                <div
                  key={node}
                  style={{
                    border: 'var(--border)',
                    borderRadius: 10,
                    padding: '9px 12px',
                    fontSize: '0.8125rem',
                    fontFamily: 'var(--font-mono)',
                    background: 'var(--ivory)',
                  }}
                >
                  {node}
                </div>
              ))}
            </div>
          </aside>

          <section className="ck-studio-canvas" aria-label="Workflow canvas preview">
            <div className="ck-node">
              <div className="ck-label">Trigger</div>
              <div style={{ fontWeight: 600, marginTop: 4 }}>attendance.updated</div>
            </div>
            <div className="ck-node-line" aria-hidden="true" />
            <div className="ck-node" style={{ background: 'var(--yellow)' }}>
              <div className="ck-label">Condition</div>
              <div style={{ fontWeight: 600, marginTop: 4 }}>Below institution threshold</div>
            </div>
            <div className="ck-node-line" aria-hidden="true" />
            <div className="ck-node" style={{ background: 'var(--mint)' }}>
              <div className="ck-label">Action</div>
              <div style={{ fontWeight: 600, marginTop: 4 }}>Notify student &amp; create advisor task</div>
            </div>
          </section>

          <aside className="ck-card ck-card-compact" style={{ justifyContent: 'flex-start' }}>
            <div className="ck-label">Node Settings</div>
            <p className="ck-card-context">
              Select a node once React Flow editing is connected in Phase 3. All user workflows remain versioned, allow-listed, and audited — no arbitrary executable code.
            </p>
            <div style={{ borderTop: 'var(--border)', paddingTop: 12 }}>
              <div className="ck-label">Guarantees</div>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: '0.875rem', lineHeight: 1.55 }}>
                <li>At-least-once delivery</li>
                <li>Idempotent side effects</li>
                <li>Human approval checkpoints</li>
                <li>Isolated BullMQ queues</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
