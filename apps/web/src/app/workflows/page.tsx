'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { WorkflowDagCanvas } from '@/components/WorkflowDagCanvas';
import { WorkflowExecutionsPanel } from '@/components/WorkflowExecutionsPanel';
import {
  fetchWorkflowTemplates,
  saveWorkflowDefinitionApi,
  simulateWorkflowTemplateApi,
  validateWorkflowApi,
  type WorkflowEdgeView,
  type WorkflowNodeView,
  type WorkflowSimulationView,
  type WorkflowTemplateView,
  type WorkflowValidationView,
} from '@/lib/api';

const DEFAULT_PAYLOADS: Record<string, string> = {
  'attendance-warning': '{\n  "attendancePercent": 68\n}',
  'fee-overdue-reminder': '{\n  "balancePaise": 4500000\n}',
  'result-publication-approval': '{\n  "examId": "exam-demo-1"\n}',
};

const PALETTE_ITEMS: Array<{
  type: WorkflowNodeView['type'];
  title: string;
  defaultLabel: string;
  defaultConfig: Record<string, unknown>;
  bg: string;
}> = [
  {
    type: 'trigger',
    title: 'trigger · event / cron',
    defaultLabel: 'Domain event trigger',
    defaultConfig: { eventType: 'attendance.updated' },
    bg: 'var(--white)',
  },
  {
    type: 'condition',
    title: 'condition · typed check',
    defaultLabel: 'Check condition',
    defaultConfig: { field: 'attendancePercent', operator: 'lt', value: 75 },
    bg: 'var(--yellow)',
  },
  {
    type: 'approval',
    title: 'approval · role gate',
    defaultLabel: 'Approval checkpoint',
    defaultConfig: { approverRole: 'HOD', subject: 'Review required' },
    bg: 'var(--yellow)',
  },
  {
    type: 'delay',
    title: 'delay · relative offset',
    defaultLabel: 'Wait before next step',
    defaultConfig: { delayHours: 24 },
    bg: 'var(--yellow)',
  },
  {
    type: 'action',
    title: 'action · allow-listed',
    defaultLabel: 'Send notification',
    defaultConfig: { actionType: 'notification.send_email', template: 'notice-v1' },
    bg: 'var(--mint)',
  },
  {
    type: 'end',
    title: 'end · terminate',
    defaultLabel: 'End workflow',
    defaultConfig: {},
    bg: 'var(--white)',
  },
];

const EVENT_TYPES = [
  'attendance.updated',
  'admission.submitted',
  'invoice.due',
  'payment.confirmed',
  'leave.requested',
  'result.submitted',
  'result.published',
  'document.uploaded',
  'schedule.cron',
  'manual.run',
];

const ACTION_TYPES = [
  'notification.send_email',
  'notification.send_push',
  'task.create',
  'report.queue',
  'document.queue_review',
  'exam.publish_result',
];

export default function WorkflowsPage() {
  const [templates, setTemplates] = useState<WorkflowTemplateView[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [graphKey, setGraphKey] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftSlug, setDraftSlug] = useState('');
  const [draftNodes, setDraftNodes] = useState<WorkflowNodeView[]>([]);
  const [draftEdges, setDraftEdges] = useState<WorkflowEdgeView[]>([]);
  const [dirty, setDirty] = useState(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [validation, setValidation] = useState<WorkflowValidationView | null>(null);
  const [simulation, setSimulation] = useState<WorkflowSimulationView | null>(null);
  const [samplePayload, setSamplePayload] = useState(DEFAULT_PAYLOADS['attendance-warning']);
  const [loading, setLoading] = useState(true);
  const [validating, setValidating] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const applyTemplate = useCallback((tpl: WorkflowTemplateView) => {
    setSelectedSlug(tpl.slug);
    setDraftSlug(tpl.slug);
    setDraftName(tpl.title);
    setDraftNodes(structuredClone(tpl.graph.nodes));
    setDraftEdges(structuredClone(tpl.graph.edges));
    setSelectedNodeId(tpl.graph.nodes[0]?.id ?? null);
    setSelectedEdgeId(null);
    setSamplePayload(DEFAULT_PAYLOADS[tpl.slug] ?? '{}');
    setGraphKey(`${tpl.slug}-${Date.now()}`);
    setDirty(false);
    setValidation(null);
    setSimulation(null);
    setFeedback(null);
    setError(null);
  }, []);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchWorkflowTemplates();
    if (res.ok && res.data.length > 0) {
      setTemplates(res.data);
      applyTemplate(res.data[0]);
    } else if (!res.ok) {
      setError(res.error);
    }
    setLoading(false);
  }, [applyTemplate]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const activeTemplate = templates.find((t) => t.slug === selectedSlug) ?? null;
  const activeNode = draftNodes.find((n) => n.id === selectedNodeId) ?? null;
  const activeEdge = draftEdges.find((e) => e.id === selectedEdgeId) ?? null;

  const currentGraph: WorkflowTemplateView['graph'] = {
    name: draftName.trim() || 'Custom Workflow',
    nodes: draftNodes,
    edges: draftEdges,
  };

  function handleSelectTemplate(slug: string) {
    const next = templates.find((t) => t.slug === slug);
    if (next) applyTemplate(next);
  }

  function addNodeOfType(type: WorkflowNodeView['type']) {
    const meta = PALETTE_ITEMS.find((p) => p.type === type);
    if (!meta) return;
    const id = `n-${type}-${Math.random().toString(36).slice(2, 6)}`;
    const nextNode: WorkflowNodeView = {
      id,
      type,
      label: meta.defaultLabel,
      config: { ...meta.defaultConfig },
    };
    setDraftNodes((prev) => [...prev, nextNode]);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    setDirty(true);
    setValidation(null);
  }

  function handleConnectEdge(source: string, target: string) {
    const exists = draftEdges.some((e) => e.source === source && e.target === target);
    if (exists) return;
    const edgeId = `e-${source}-${target}-${Math.random().toString(36).slice(2, 5)}`;
    const sourceNode = draftNodes.find((n) => n.id === source);
    const nextEdge: WorkflowEdgeView = {
      id: edgeId,
      source,
      target,
      ...(sourceNode?.type === 'condition' ? { conditionBranch: 'true' } : {}),
    };
    setDraftEdges((prev) => [...prev, nextEdge]);
    setSelectedEdgeId(edgeId);
    setSelectedNodeId(null);
    setDirty(true);
    setValidation(null);
  }

  function updateNodeLabel(id: string, label: string) {
    setDraftNodes((prev) => prev.map((n) => (n.id === id ? { ...n, label } : n)));
    setDirty(true);
  }

  function updateNodeConfigField(id: string, key: string, value: unknown) {
    setDraftNodes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, config: { ...n.config, [key]: value } } : n)),
    );
    setDirty(true);
    setValidation(null);
  }

  function deleteNode(id: string) {
    setDraftNodes((prev) => prev.filter((n) => n.id !== id));
    setDraftEdges((prev) => prev.filter((e) => e.source !== id && e.target !== id));
    setSelectedNodeId(null);
    setDirty(true);
    setValidation(null);
  }

  function setEdgeBranch(id: string, branch: '' | 'true' | 'false') {
    setDraftEdges((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        const copy = { ...e };
        if (branch) copy.conditionBranch = branch;
        else delete copy.conditionBranch;
        return copy;
      }),
    );
    setDirty(true);
    setValidation(null);
  }

  function deleteEdge(id: string) {
    setDraftEdges((prev) => prev.filter((e) => e.id !== id));
    setSelectedEdgeId(null);
    setDirty(true);
    setValidation(null);
  }

  async function handleValidate() {
    setValidating(true);
    setError(null);
    setFeedback(null);
    const res = await validateWorkflowApi(currentGraph);
    if (res.ok) setValidation(res.data);
    else setError(res.error);
    setValidating(false);
  }

  async function handleSaveVersion() {
    setSaving(true);
    setError(null);
    setFeedback(null);
    const res = await saveWorkflowDefinitionApi({
      slug: draftSlug.trim() || 'custom-workflow',
      name: draftName.trim() || 'Custom Workflow',
      description: activeTemplate?.description,
      graph: currentGraph,
    });
    if (res.ok) {
      setDirty(false);
      setFeedback(`Saved & activated "${res.slug}" as immutable version v${res.version}.`);
    } else {
      setError(res.error);
    }
    setSaving(false);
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
    if (res.ok) setSimulation(res.data);
    else setError(res.error);
    setSimulating(false);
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
            marginBottom: 14,
          }}
        >
          <div>
            <div className="ck-label">
              Automation · React Flow Drag-and-Drop DAG Editor {dirty ? '· Unsaved changes' : ''}
            </div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              {draftName || 'Workflow Studio'}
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
            <Button variant="secondary" disabled={draftNodes.length === 0 || validating} onClick={() => void handleValidate()}>
              {validating ? 'Validating…' : 'Validate DAG'}
            </Button>
            <Button variant="secondary" disabled={!activeTemplate || simulating} onClick={() => void handleSimulate()}>
              {simulating ? 'Simulating…' : 'Test run'}
            </Button>
            <Button variant="primary" disabled={draftNodes.length === 0 || saving} onClick={() => void handleSaveVersion()}>
              {saving ? 'Saving…' : 'Save & activate'}
            </Button>
          </div>
        </div>

        <div className="ck-filter-bar" style={{ marginBottom: 12 }}>
          <input
            type="text"
            className="ck-input"
            aria-label="Workflow name"
            placeholder="Workflow name"
            value={draftName}
            onChange={(e) => {
              setDraftName(e.target.value);
              setDirty(true);
            }}
            style={{ minWidth: 220 }}
          />
          <input
            type="text"
            className="ck-input ck-mono-id"
            aria-label="Workflow slug"
            placeholder="workflow-slug"
            value={draftSlug}
            onChange={(e) => {
              setDraftSlug(e.target.value);
              setDirty(true);
            }}
            style={{ width: 220 }}
          />
          <span className="ck-meta" style={{ opacity: 0.72 }}>
            Drag nodes from the palette (or click +), drag handles to connect, click edges to branch.
          </span>
        </div>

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
          <aside className="ck-card ck-card-compact" style={{ justifyContent: 'flex-start', gap: 10 }}>
            <div className="ck-label">Drag or Click to Add</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {PALETTE_ITEMS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/ckmos-node-type', item.type);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => addNodeOfType(item.type)}
                  style={{
                    border: '1px solid var(--ink)',
                    borderRadius: 10,
                    padding: '9px 12px',
                    fontSize: '0.78rem',
                    fontFamily: 'var(--font-mono)',
                    background: item.bg,
                    color: 'var(--ink)',
                    textAlign: 'left',
                    cursor: 'grab',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>{item.title}</span>
                  <span style={{ fontWeight: 700 }}>+</span>
                </button>
              ))}
            </div>
            {activeTemplate && (
              <Button variant="secondary" onClick={() => applyTemplate(activeTemplate)}>
                Reset template
              </Button>
            )}
          </aside>

          {loading ? (
            <section className="ck-studio-canvas" aria-label="Workflow canvas">
              <div className="ck-skeleton" style={{ height: 320, width: '100%' }} />
            </section>
          ) : (
            <WorkflowDagCanvas
              graphKey={graphKey}
              nodes={draftNodes}
              edges={draftEdges}
              selectedNodeId={selectedNodeId}
              selectedEdgeId={selectedEdgeId}
              simulation={simulation}
              onSelectNode={setSelectedNodeId}
              onSelectEdge={setSelectedEdgeId}
              onConnectEdge={handleConnectEdge}
              onDropNewNode={(type) => addNodeOfType(type)}
            />
          )}

          <aside className="ck-card ck-card-compact" style={{ justifyContent: 'flex-start', gap: 12 }}>
            <div className="ck-label">
              {activeEdge ? 'Edge Inspector' : 'Node Inspector'}
            </div>

            {activeEdge ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="ck-mono-id" style={{ fontSize: '0.75rem' }}>
                  {activeEdge.source} → {activeEdge.target}
                </div>
                <label className="ck-label" style={{ fontSize: '0.65rem' }}>
                  Condition Branch Label
                </label>
                <select
                  className="ck-select"
                  value={activeEdge.conditionBranch || ''}
                  onChange={(e) => setEdgeBranch(activeEdge.id, e.target.value as '' | 'true' | 'false')}
                >
                  <option value="">None (unconditional)</option>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
                <Button variant="secondary" onClick={() => deleteEdge(activeEdge.id)}>
                  Delete edge
                </Button>
              </div>
            ) : activeNode ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <div className="ck-meta" style={{ opacity: 0.72 }}>ID / Type</div>
                  <div className="ck-mono-id" style={{ fontSize: '0.75rem' }}>
                    {activeNode.id} · <span className="ck-badge">{activeNode.type}</span>
                  </div>
                </div>
                <div>
                  <label className="ck-meta" style={{ opacity: 0.72, display: 'block', marginBottom: 4 }}>
                    Label
                  </label>
                  <input
                    type="text"
                    className="ck-input"
                    value={activeNode.label}
                    onChange={(e) => updateNodeLabel(activeNode.id, e.target.value)}
                    style={{ width: '100%' }}
                  />
                </div>

                {activeNode.type === 'trigger' && (
                  <>
                    <label className="ck-meta" style={{ opacity: 0.72 }}>Event Type</label>
                    <select
                      className="ck-select"
                      value={String(activeNode.config.eventType || 'attendance.updated')}
                      onChange={(e) => updateNodeConfigField(activeNode.id, 'eventType', e.target.value)}
                    >
                      {EVENT_TYPES.map((ev) => (
                        <option key={ev} value={ev}>{ev}</option>
                      ))}
                    </select>
                    {activeNode.config.eventType === 'schedule.cron' && (
                      <>
                        <label className="ck-meta" style={{ opacity: 0.72 }}>Cron (5-field)</label>
                        <input
                          type="text"
                          className="ck-input ck-mono-id"
                          value={String(activeNode.config.cron || '0 8 1 * *')}
                          onChange={(e) => updateNodeConfigField(activeNode.id, 'cron', e.target.value)}
                        />
                      </>
                    )}
                  </>
                )}

                {activeNode.type === 'action' && (
                  <>
                    <label className="ck-meta" style={{ opacity: 0.72 }}>Action Type</label>
                    <select
                      className="ck-select"
                      value={String(activeNode.config.actionType || 'notification.send_email')}
                      onChange={(e) => updateNodeConfigField(activeNode.id, 'actionType', e.target.value)}
                    >
                      {ACTION_TYPES.map((ac) => (
                        <option key={ac} value={ac}>{ac}</option>
                      ))}
                    </select>
                  </>
                )}

                {activeNode.type === 'approval' && (
                  <>
                    <label className="ck-meta" style={{ opacity: 0.72 }}>Approver Role</label>
                    <select
                      className="ck-select"
                      value={String(activeNode.config.approverRole || 'HOD')}
                      onChange={(e) => updateNodeConfigField(activeNode.id, 'approverRole', e.target.value)}
                    >
                      <option value="HOD">HOD</option>
                      <option value="EXAM_CONTROLLER">EXAM_CONTROLLER</option>
                      <option value="FINANCE_OFFICER">FINANCE_OFFICER</option>
                      <option value="REGISTRAR">REGISTRAR</option>
                      <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                    </select>
                  </>
                )}

                {activeNode.type === 'condition' && (
                  <>
                    <label className="ck-meta" style={{ opacity: 0.72 }}>Field</label>
                    <input
                      type="text"
                      className="ck-input ck-mono-id"
                      value={String(activeNode.config.field || '')}
                      onChange={(e) => updateNodeConfigField(activeNode.id, 'field', e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select
                        className="ck-select"
                        value={String(activeNode.config.operator || 'lt')}
                        onChange={(e) => updateNodeConfigField(activeNode.id, 'operator', e.target.value)}
                      >
                        <option value="lt">&lt;</option>
                        <option value="lte">&lt;=</option>
                        <option value="gt">&gt;</option>
                        <option value="gte">&gt;=</option>
                        <option value="eq">==</option>
                        <option value="neq">!=</option>
                      </select>
                      <input
                        type="text"
                        className="ck-input ck-mono-id"
                        value={String(activeNode.config.value ?? '')}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const num = Number(raw);
                          updateNodeConfigField(
                            activeNode.id,
                            'value',
                            raw !== '' && !Number.isNaN(num) ? num : raw,
                          );
                        }}
                        style={{ flex: 1, minWidth: 60 }}
                      />
                    </div>
                  </>
                )}

                <Button variant="secondary" onClick={() => deleteNode(activeNode.id)}>
                  Delete node
                </Button>
              </div>
            ) : (
              <p className="ck-card-context">
                Select any node or edge on the canvas to edit its label, configuration, or branch condition.
              </p>
            )}

            <div style={{ borderTop: 'var(--border)', paddingTop: 10 }}>
              <div className="ck-label">Safety Guarantees</div>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: '0.8rem', lineHeight: 1.5 }}>
                <li>Strict DAG (cycles rejected server-side)</li>
                <li>Zero arbitrary script nodes</li>
                <li>Immutable version-pinned saves</li>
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

        <WorkflowExecutionsPanel />
      </div>
    </AppShell>
  );
}
