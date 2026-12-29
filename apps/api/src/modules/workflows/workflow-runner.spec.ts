import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_WORKFLOW_TEMPLATES } from '@ckmos/workflow-schema';
import { evaluateTypedCondition, planWorkflowRun } from './workflow-runner';

describe('safe DAG workflow runner', () => {
  it('evaluates typed conditions against institution settings without eval()', () => {
    const config = {
      field: 'attendancePercent',
      operator: 'lt',
      valueRef: 'settings.attendanceThresholdPct',
    };
    assert.equal(evaluateTypedCondition(config, { attendancePercent: 68 }, { attendanceThresholdPct: 75 }), true);
    assert.equal(evaluateTypedCondition(config, { attendancePercent: 82 }, { attendanceThresholdPct: 75 }), false);
  });

  it('branches attendance-warning template correctly on true and false', () => {
    const tpl = STARTER_WORKFLOW_TEMPLATES.find((t) => t.slug === 'attendance-warning')!;
    const low = planWorkflowRun(tpl.graph, { attendancePercent: 64 }, { attendanceThresholdPct: 75 });
    assert.equal(low.finalStatus, 'SUCCEEDED');
    assert.ok(low.steps.some((s) => s.nodeId === 'n-notify'));
    assert.ok(low.steps.some((s) => s.nodeId === 'n-task'));

    const healthy = planWorkflowRun(tpl.graph, { attendancePercent: 90 }, { attendanceThresholdPct: 75 });
    assert.equal(healthy.finalStatus, 'SUCCEEDED');
    assert.equal(healthy.steps.some((s) => s.nodeId === 'n-notify'), false);
  });

  it('pauses at approval checkpoint for result-publication template', () => {
    const tpl = STARTER_WORKFLOW_TEMPLATES.find((t) => t.slug === 'result-publication-approval')!;
    const run = planWorkflowRun(tpl.graph, { examId: 'ex-1' });
    assert.equal(run.finalStatus, 'WAITING_FOR_APPROVAL');
    assert.equal(run.pendingApproval?.approverRole, 'EXAM_CONTROLLER');
    assert.equal(run.steps.some((s) => s.nodeId === 'n-publish'), false);
  });
});
