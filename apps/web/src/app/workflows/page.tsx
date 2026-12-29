'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  activateWorkflowTemplateApi,
  fetchWorkflowTemplates,
  simulateWorkflowTemplateApi,
  validateWorkflowApi,
  type WorkflowSimulationView,
  type WorkflowTemplateView,
  type WorkflowValidationView,
} from '@/lib/api';

const DEFAULT_PAYLOADS: Record<string, string> = {
  'attendance-warning': '{\n  "attendancePercent": 68\n}',
  'fee-overdue-reminder': '{\n  "balancePaise": 4500000\n}',
  'result-publication-approval': '{\n  "examId": "exam-demo-1"\n}',
};

const NODE_PALETTE = [
  'trigger · domain event',
  'condition · typed check',
  'approval · role gate',
  'delay · relative offset',
  'action · allow-listed',
  'end · terminate',
];

export default function WorkflowsPage() {
  const [templates, setTemplates] = useState<WorkflowTemplateView[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [validation, setValidation] = useState<WorkflowValidationView | null>(null);
  const [simulation, setSimulation] = useState<WorkflowSimulationView | null>(null);
  const [samplePayload, setSamplePayload] = useState(DEFAULT_PAYLOADS['attendance-warning']);
  const [loading, setLoading] = useState(true);
  const [validating, setValidating] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchWorkflowTemplates();
    if (res.ok && res.data.length > 0) {
      setTemplates(res.data);
      setSelectedSlug((prev) => prev || res.data[0].slug);
      setSelectedNodeId((prev) => prev || res.data[0].graph.nodes[0]?.id || null);
    } else if (!res.ok) {
      setError(res.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const activeTemplate = templates.find((t) => t.slug === selectedSlug) ?? templates[0] ?? null;
  const activeNode =
    activeTemplate?.graph.nodes.find((n) => n.id === selectedNodeId) ??
    activeTemplate?.graph.nodes[0] ??
    null;

  function handleSelectTemplate(slug: string) {
    setSelectedSlug(slug);
    const next = templates.find((t) => t.slug === slug);
    setSelectedNodeId(next?.graph.nodes[0]?.id ?? null);
    setSamplePayload(DEFAULT_PAYLOADS[slug] ?? '{}');
    setValidation(null);
    setSimulation(null);
    setFeedback(null);
    setError(null);
  }

  async function handleSimulate() {
    if (!activeTemplate) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(samplePayload);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Payload must be a JSON object.');
      }
    } catch {
      setError('Sample payload must be a valid JSON object.');
      return;
    }
    setSimulating(true);
    setError(null);
    setFeedback(null);
    const res = await simulateWorkflowTemplateApi(activeTemplate.slug, parsed);
    if (res.ok) {
      setSimulation(res.data);
    } else {
      setError(res.error);
    }
    setSimulating(false);
  }

  async function handleValidate() {
    if (!activeTemplate) return;
    setValidating(true);
    setError(null);
    setFeedback(null);
    const res = await validateWorkflowApi(activeTemplate.graph);
    if (res.ok) {
      setValidation(res.data);
    } else {
      setError(res.error);
    }
    setValidating(false);
  }

  async function handleActivate() {
    if (!activeTemplate) return;
    setActivating(true);
    setError(null);
    setFeedback(null);
    const res = await activateWorkflowTemplateApi(activeTemplate.slug);
    if (res.ok) {
      setFeedback(`Activated "${activeTemplate.title}" as immutable version v${res.version}.`);
    } else {
      setError(res.error);
    }
    setActivating(false);
  }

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
            <div className="ck-label">Automation · Strict DAG Studio</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              {activeTemplate ? activeTemplate.title : 'Workflow Studio'}
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {templates.length > 0 && (
              <select
                className="ck-select"
                aria-label="Choose starter template"
                value={selectedSlug}
                onChange={(e) => handleSelectTemplate(e.target.value)}
              >
                {templates.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    Template: {t.title}
                  </option>
                ))}
              </select>
            )}
            <Button
              variant="secondary"
              disabled={!activeTemplate || validating}
              onClick={() => void handleValidate()}
            >
              {validating ? 'Validating…' : 'Validate DAG'}
            </Button>
            <Button
              variant="secondary"
              disabled={!activeTemplate || simulating}
              onClick={() => void handleSimulate()}
            >
              {simulating ? 'Simulating…' : 'Test run'}
            </Button>
            <Button
              variant="primary"
              disabled={!activeTemplate || activating}
              onClick={() => void handleActivate()}
            >
              {activating ? 'Activating…' : 'Activate'}
            </Button>
          </div>
        </div>

        {activeTemplate && (
          <p className="ck-card-context" style={{ marginBottom: 14 }}>
            {activeTemplate.description}
          </p>
        )}

        {feedback && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadTemplates()}>
              Retry
            </Button>
          </div>
        )}

        {validation && (
          <div
            className="ck-notice"
            style={{ background: validation.valid ? 'var(--mint)' : 'var(--yellow)' }}
            role="status"
          >
            <div>
              <strong>{validation.valid ? 'DAG valid.' : 'Validation issues found.'}</strong>{' '}
              <span className="ck-mono-id">
                {validation.stats.nodeCount} nodes · {validation.stats.edgeCount} edges · depth{' '}
                {validation.stats.maxDepth} · approval gate:{' '}
                {validation.stats.hasApprovalCheckpoint ? 'yes' : 'no'}
              </span>
              {validation.issues.length > 0 && (
                <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                  {validation.issues.map((issue, i) => (
                    <li key={`${issue.code}-${i}`} className="ck-mono-id">
                      {issue.code}: {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <div className="ck-studio-grid">
          <aside className="ck-card ck-card-compact" style={{ justifyContent: 'flex-start' }}>
            <div className="ck-label">Allow-Listed Nodes</div>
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

          <section className="ck-studio-canvas" aria-label="Workflow canvas">
            {loading ? (
              <div className="ck-skeleton" style={{ height: 260, width: 240 }} />
            ) : !activeTemplate ? (
              <p className="ck-card-context">Start the CKMOS API to load starter workflow templates.</p>
            ) : (
              activeTemplate.graph.nodes.map((node, idx) => {
                const isSelected = activeNode?.id === node.id;
                const bg =
                  node.type === 'condition' || node.type === 'approval' || node.type === 'delay'
                    ? 'var(--yellow)'
                    : node.type === 'action'
                      ? 'var(--mint)'
                      : 'var(--white)';
                return (
                  <React.Fragment key={node.id}>
                    {idx > 0 && <div className="ck-node-line" aria-hidden="true" />}
                    <button
                      type="button"
                      onClick={() => setSelectedNodeId(node.id)}
                      className="ck-node"
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        background: bg,
                        color: 'var(--ink)',
                        borderWidth: isSelected ? 2 : 1,
                        borderColor: 'var(--ink)',
                      }}
                    >
                      <div className="ck-label">{node.type}</div>
                      <div style={{ fontWeight: 600, marginTop: 4 }}>{node.label}</div>
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </section>

          <aside className="ck-card ck-card-compact" style={{ justifyContent: 'flex-start' }}>
            <div className="ck-label">Node Inspector</div>
            {activeNode ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <div className="ck-meta" style={{ opacity: 0.72 }}>ID</div>
                  <div className="ck-mono-id">{activeNode.id}</div>
                </div>
                <div>
                  <div className="ck-meta" style={{ opacity: 0.72 }}>Type</div>
                  <span className="ck-badge">{activeNode.type}</span>
                </div>
                <div>
                  <div className="ck-meta" style={{ opacity: 0.72 }}>Label</div>
                  <div style={{ fontWeight: 600 }}>{activeNode.label}</div>
                </div>
                <div>
                  <div className="ck-meta" style={{ opacity: 0.72 }}>Configuration</div>
                  <pre
                    className="ck-mono-id"
                    style={{
                      margin: '6px 0 0',
                      padding: 10,
                      borderRadius: 10,
                      background: 'var(--ivory)',
                      border: 'var(--border)',
                      overflowX: 'auto',
                      fontSize: '0.75rem',
                    }}
                  >
                    {JSON.stringify(activeNode.config, null, 2)}
                  </pre>
                </div>
              </div>
            ) : (
              <p className="ck-card-context">Select a node on the canvas to inspect its configuration.</p>
            )}

            <div style={{ borderTop: 'var(--border)', paddingTop: 12, marginTop: 8 }}>
              <div className="ck-label">Safety Guarantees</div>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: '0.875rem', lineHeight: 1.55 }}>
                <li>Strict DAG (no infinite loops)</li>
                <li>Zero arbitrary script execution</li>
                <li>Version-pinned activations</li>
                <li>Approval gates on result publish</li>
              </ul>
            </div>
          </aside>
        </div>

        <section className="ck-card ck-card-compact" style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="ck-label">Dry-Run Simulator (Zero Side Effects)</div>
            {simulation && (
              <span
                className={
                  simulation.finalStatus === 'WAITING_FOR_APPROVAL'
                    ? 'ck-badge ck-badge-yellow'
                    : 'ck-badge ck-badge-mint'
                }
              >
                {simulation.finalStatus}
              </span>
            )}
          </div>
          <textarea
            rows={3}
            className="ck-mono-id"
            aria-label="Sample event payload JSON"
            value={samplePayload}
            onChange={(e) => setSamplePayload(e.target.value)}
            style={{
              width: '100%',
              border: 'var(--border)',
              borderRadius: 12,
              padding: 12,
              background: 'var(--ivory)',
              color: 'var(--ink)',
            }}
          />
          {simulation && (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Node</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Trace Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {simulation.steps.map((step) => (
                    <tr key={step.nodeId}>
                      <td style={{ fontWeight: 600 }}>{step.label}</td>
                      <td className="ck-mono-id">{step.nodeType}</td>
                      <td>
                        <span
                          className={
                            step.status === 'WAITING_FOR_APPROVAL'
                              ? 'ck-badge ck-badge-yellow'
                              : 'ck-badge ck-badge-mint'
                          }
                        >
                          {step.status}
                        </span>
                      </td>
                      <td className="ck-mono-id">{step.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
