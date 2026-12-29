import type { WorkflowGraph, WorkflowNode } from '@ckmos/workflow-schema';

export interface SimulatedStep {
  nodeId: string;
  nodeType: string;
  label: string;
  status: 'SUCCEEDED' | 'WAITING_FOR_APPROVAL' | 'SKIPPED';
  summary: string;
}

export interface WorkflowSimulationPlan {
  finalStatus: 'SUCCEEDED' | 'WAITING_FOR_APPROVAL';
  steps: SimulatedStep[];
  pendingApproval: { subject: string; approverRole: string } | null;
}

export interface EvaluationSettings {
  attendanceThresholdPct: number;
}

/**
 * Safely evaluates a typed condition node without eval() or arbitrary script execution.
 */
export function evaluateTypedCondition(
  config: Record<string, unknown>,
  payload: Record<string, unknown>,
  settings: EvaluationSettings,
): boolean {
  const field = String(config.field ?? '');
  const operator = String(config.operator ?? 'eq');
  const left = payload[field];

  let right: unknown = config.value;
  if (config.valueRef === 'settings.attendanceThresholdPct') {
    right = settings.attendanceThresholdPct;
  }

  if (typeof left === 'number' && typeof right === 'number') {
    switch (operator) {
      case 'lt':
        return left < right;
      case 'lte':
        return left <= right;
      case 'gt':
        return left > right;
      case 'gte':
        return left >= right;
      case 'eq':
        return left === right;
      case 'neq':
        return left !== right;
      default:
        return false;
    }
  }

  if (typeof left === 'string' && typeof right === 'string') {
    if (operator === 'eq') return left === right;
    if (operator === 'neq') return left !== right;
  }

  return false;
}

/**
 * Walks a validated DAG workflow graph deterministically against sample or live event payloads.
 * Stops cleanly at the first approval checkpoint without bypassing human authority.
 */
export function planWorkflowRun(
  graph: WorkflowGraph,
  payload: Record<string, unknown>,
  settings: EvaluationSettings = { attendanceThresholdPct: 75 },
): WorkflowSimulationPlan {
  const nodeMap = new Map<string, WorkflowNode>(graph.nodes.map((n) => [n.id, n]));
  const trigger = graph.nodes.find((n) => n.type === 'trigger');
  if (!trigger) {
    return { finalStatus: 'SUCCEEDED', steps: [], pendingApproval: null };
  }

  const steps: SimulatedStep[] = [];
  let current: WorkflowNode | undefined = trigger;
  const visited = new Set<string>();
  let pendingApproval: { subject: string; approverRole: string } | null = null;
  let finalStatus: 'SUCCEEDED' | 'WAITING_FOR_APPROVAL' = 'SUCCEEDED';

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    const outgoing = graph.edges.filter((e) => e.source === current!.id);

    if (current.type === 'trigger') {
      steps.push({
        nodeId: current.id,
        nodeType: current.type,
        label: current.label,
        status: 'SUCCEEDED',
        summary: `Triggered on ${String(current.config?.eventType ?? 'event')}`,
      });
      current = outgoing[0] ? nodeMap.get(outgoing[0].target) : undefined;
      continue;
    }

    if (current.type === 'condition') {
      const matched = evaluateTypedCondition(current.config ?? {}, payload, settings);
      steps.push({
        nodeId: current.id,
        nodeType: current.type,
        label: current.label,
        status: 'SUCCEEDED',
        summary: `Condition evaluated to ${matched ? 'TRUE' : 'FALSE'}`,
      });
      const chosenEdge = outgoing.find(
        (e) => e.conditionBranch === (matched ? 'true' : 'false'),
      );
      current = chosenEdge ? nodeMap.get(chosenEdge.target) : undefined;
      continue;
    }

    if (current.type === 'delay') {
      steps.push({
        nodeId: current.id,
        nodeType: current.type,
        label: current.label,
        status: 'SUCCEEDED',
        summary: 'Scheduled wait simulated (skipped delay in dry run)',
      });
      current = outgoing[0] ? nodeMap.get(outgoing[0].target) : undefined;
      continue;
    }

    if (current.type === 'approval') {
      const approverRole = String(current.config?.approverRole ?? 'SUPER_ADMIN');
      steps.push({
        nodeId: current.id,
        nodeType: current.type,
        label: current.label,
        status: 'WAITING_FOR_APPROVAL',
        summary: `Paused for ${approverRole} approval`,
      });
      pendingApproval = { subject: `${graph.name}: ${current.label}`, approverRole };
      finalStatus = 'WAITING_FOR_APPROVAL';
      break;
    }

    if (current.type === 'action') {
      steps.push({
        nodeId: current.id,
        nodeType: current.type,
        label: current.label,
        status: 'SUCCEEDED',
        summary: `Would execute ${String(current.config?.actionType ?? 'action')}`,
      });
      current = outgoing[0] ? nodeMap.get(outgoing[0].target) : undefined;
      continue;
    }

    if (current.type === 'end') {
      steps.push({
        nodeId: current.id,
        nodeType: current.type,
        label: current.label,
        status: 'SUCCEEDED',
        summary: 'Workflow completed',
      });
      break;
    }

    break;
  }

  return { finalStatus, steps, pendingApproval };
}
