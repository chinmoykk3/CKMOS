export const ALLOWED_NODE_TYPES = [
  'trigger',
  'condition',
  'approval',
  'action',
  'delay',
  'end',
] as const;

export type WorkflowNodeType = (typeof ALLOWED_NODE_TYPES)[number];

export const ALLOWED_TRIGGER_EVENTS = [
  'attendance.updated',
  'admission.submitted',
  'invoice.issued',
  'payment.verified',
  'leave.requested',
  'result.submitted',
  'result.published',
  'document.uploaded',
  'schedule.cron',
  'manual.run',
] as const;

export const ALLOWED_ACTION_TYPES = [
  'notification.send_email',
  'notification.send_push',
  'task.create',
  'report.queue',
  'document.queue_review',
  'exam.publish_result',
  'webhook.dispatch',
] as const;

export const MAX_WORKFLOW_NODES = 40;
export const MAX_WORKFLOW_DEPTH = 15;

export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  label: string;
  config: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  conditionBranch?: 'true' | 'false';
}

export interface WorkflowGraph {
  name: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface WorkflowValidationIssue {
  code: string;
  nodeId?: string;
  message: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  issues: WorkflowValidationIssue[];
  stats: {
    nodeCount: number;
    edgeCount: number;
    maxDepth: number;
    hasApprovalCheckpoint: boolean;
  };
}

/**
 * Validates a workflow graph as a strict DAG using allow-listed node, trigger, and action types.
 * Explicitly blocks arbitrary code/script nodes per architecture rules.
 */
export function validateWorkflowGraph(graph: WorkflowGraph): WorkflowValidationResult {
  const issues: WorkflowValidationIssue[] = [];
  const nodeMap = new Map<string, WorkflowNode>();
  const allowedNodeSet = new Set<string>(ALLOWED_NODE_TYPES);
  const allowedTriggerSet = new Set<string>(ALLOWED_TRIGGER_EVENTS);
  const allowedActionSet = new Set<string>(ALLOWED_ACTION_TYPES);

  if (graph.nodes.length === 0) {
    issues.push({ code: 'EMPTY_GRAPH', message: 'Workflow must contain at least one trigger and one end node.' });
  }

  if (graph.nodes.length > MAX_WORKFLOW_NODES) {
    issues.push({
      code: 'MAX_NODES_EXCEEDED',
      message: `Workflow exceeds the maximum of ${MAX_WORKFLOW_NODES} nodes.`,
    });
  }

  let triggerCount = 0;
  let endCount = 0;
  let hasApprovalCheckpoint = false;

  for (const node of graph.nodes) {
    if (nodeMap.has(node.id)) {
      issues.push({
        code: 'DUPLICATE_NODE_ID',
        nodeId: node.id,
        message: `Duplicate node ID "${node.id}".`,
      });
      continue;
    }
    nodeMap.set(node.id, node);

    if (!allowedNodeSet.has(node.type)) {
      issues.push({
        code: 'FORBIDDEN_NODE_TYPE',
        nodeId: node.id,
        message: `Node type "${String(node.type)}" is not allow-listed (custom code nodes are disabled).`,
      });
      continue;
    }

    if (node.type === 'trigger') {
      triggerCount += 1;
      const eventType = String(node.config?.eventType ?? '');
      if (!allowedTriggerSet.has(eventType)) {
        issues.push({
          code: 'INVALID_TRIGGER_EVENT',
          nodeId: node.id,
          message: `Trigger eventType "${eventType}" is not allow-listed.`,
        });
      }
    }

    if (node.type === 'action') {
      const actionType = String(node.config?.actionType ?? '');
      if (!allowedActionSet.has(actionType)) {
        issues.push({
          code: 'INVALID_ACTION_TYPE',
          nodeId: node.id,
          message: `Action actionType "${actionType}" is not allow-listed.`,
        });
      }
    }

    if (node.type === 'approval') {
      hasApprovalCheckpoint = true;
      const approverRole = String(node.config?.approverRole ?? '').trim();
      if (!approverRole) {
        issues.push({
          code: 'MISSING_APPROVER_ROLE',
          nodeId: node.id,
          message: 'Approval node must specify a target approverRole.',
        });
      }
    }

    if (node.type === 'end') {
      endCount += 1;
    }
  }

  if (triggerCount !== 1) {
    issues.push({
      code: 'INVALID_TRIGGER_COUNT',
      message: `Workflow must have exactly 1 trigger node (found ${triggerCount}).`,
    });
  }

  if (endCount < 1) {
    issues.push({
      code: 'MISSING_END_NODE',
      message: 'Workflow must have at least 1 end node.',
    });
  }

  // Validate edges and build adjacency list
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const id of nodeMap.keys()) {
    adj.set(id, []);
    inDegree.set(id, 0);
  }

  for (const edge of graph.edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) {
      issues.push({
        code: 'DANGLING_EDGE',
        message: `Edge "${edge.id}" references an unknown node ("${edge.source}" -> "${edge.target}").`,
      });
      continue;
    }
    adj.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  // Kahn's topological sort for strict DAG cycle detection + max depth computation
  const queue: string[] = [];
  const depth = new Map<string, number>();
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(id);
      depth.set(id, 1);
    }
  }

  let visited = 0;
  let maxDepth = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visited += 1;
    const currentDepth = depth.get(current) ?? 1;
    if (currentDepth > maxDepth) maxDepth = currentDepth;

    for (const next of adj.get(current) ?? []) {
      const nextDepth = Math.max(depth.get(next) ?? 1, currentDepth + 1);
      depth.set(next, nextDepth);
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  if (visited !== nodeMap.size && nodeMap.size > 0) {
    issues.push({
      code: 'CYCLE_DETECTED',
      message: 'Workflow graph must be acyclic (DAG). Remove looping edges.',
    });
  }

  if (maxDepth > MAX_WORKFLOW_DEPTH) {
    issues.push({
      code: 'MAX_DEPTH_EXCEEDED',
      message: `Workflow depth (${maxDepth}) exceeds maximum allowed depth of ${MAX_WORKFLOW_DEPTH}.`,
    });
  }

  // Ensure consequential exam publication always includes an approval checkpoint
  const publishesResults = graph.nodes.some(
    (n) => n.type === 'action' && n.config?.actionType === 'exam.publish_result',
  );
  if (publishesResults && !hasApprovalCheckpoint) {
    issues.push({
      code: 'APPROVAL_REQUIRED_FOR_PUBLISH',
      message: 'Workflows that publish exam results must include an approval checkpoint node.',
    });
  }

  return {
    valid: issues.length === 0,
    issues,
    stats: {
      nodeCount: nodeMap.size,
      edgeCount: graph.edges.length,
      maxDepth,
      hasApprovalCheckpoint,
    },
  };
}
