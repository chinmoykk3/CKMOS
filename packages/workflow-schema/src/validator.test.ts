import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_WORKFLOW_TEMPLATES } from './templates';
import { validateWorkflowGraph, type WorkflowGraph } from './validator';

describe('workflow DAG validator and starter templates', () => {
  it('validates all starter workflow templates cleanly', () => {
    for (const tpl of STARTER_WORKFLOW_TEMPLATES) {
      const result = validateWorkflowGraph(tpl.graph);
      assert.equal(result.valid, true, `${tpl.slug} failed: ${JSON.stringify(result.issues)}`);
    }
  });

  it('rejects cycles to enforce strict DAG execution', () => {
    const graph: WorkflowGraph = {
      name: 'Looping Workflow',
      nodes: [
        { id: 't', type: 'trigger', label: 'Start', config: { eventType: 'attendance.updated' } },
        { id: 'a', type: 'action', label: 'Notify', config: { actionType: 'notification.send_email' } },
        { id: 'b', type: 'action', label: 'Task', config: { actionType: 'task.create' } },
        { id: 'e', type: 'end', label: 'End', config: {} },
      ],
      edges: [
        { id: '1', source: 't', target: 'a' },
        { id: '2', source: 'a', target: 'b' },
        { id: '3', source: 'b', target: 'a' },
        { id: '4', source: 'b', target: 'e' },
      ],
    };
    const res = validateWorkflowGraph(graph);
    assert.equal(res.valid, false);
    assert.ok(res.issues.some((i) => i.code === 'CYCLE_DETECTED'));
  });

  it('blocks custom code nodes and unapproved result publication', () => {
    const graph = {
      name: 'Unsafe Workflow',
      nodes: [
        { id: 't', type: 'trigger', label: 'Start', config: { eventType: 'result.submitted' } },
        { id: 's', type: 'script', label: 'Run JS', config: {} },
        { id: 'p', type: 'action', label: 'Publish', config: { actionType: 'exam.publish_result' } },
        { id: 'e', type: 'end', label: 'End', config: {} },
      ],
      edges: [
        { id: '1', source: 't', target: 's' },
        { id: '2', source: 's', target: 'p' },
        { id: '3', source: 'p', target: 'e' },
      ],
    } as unknown as WorkflowGraph;

    const res = validateWorkflowGraph(graph);
    assert.equal(res.valid, false);
    assert.ok(res.issues.some((i) => i.code === 'FORBIDDEN_NODE_TYPE'));
    assert.ok(res.issues.some((i) => i.code === 'APPROVAL_REQUIRED_FOR_PUBLISH'));
  });

  it('catches dangling edges and missing trigger/end nodes', () => {
    const res = validateWorkflowGraph({
      name: 'Broken Graph',
      nodes: [
        { id: 'a', type: 'action', label: 'Notify', config: { actionType: 'task.create' } },
      ],
      edges: [{ id: '1', source: 'a', target: 'ghost' }],
    });
    assert.equal(res.valid, false);
    assert.ok(res.issues.some((i) => i.code === 'INVALID_TRIGGER_COUNT'));
    assert.ok(res.issues.some((i) => i.code === 'MISSING_END_NODE'));
    assert.ok(res.issues.some((i) => i.code === 'DANGLING_EDGE'));
  });
});
