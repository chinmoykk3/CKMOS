import type { WorkflowGraph } from './validator';

export interface WorkflowTemplate {
  slug: string;
  title: string;
  description: string;
  graph: WorkflowGraph;
}

export const STARTER_WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    slug: 'attendance-warning',
    title: 'Attendance Warning & Advisor Task',
    description:
      'When attendance updates below the institution-configured threshold, notify the student and create an advisor follow-up task.',
    graph: {
      name: 'Attendance Warning',
      nodes: [
        {
          id: 'n-trigger',
          type: 'trigger',
          label: 'Attendance updated',
          config: { eventType: 'attendance.updated' },
        },
        {
          id: 'n-check',
          type: 'condition',
          label: 'Below institution threshold',
          config: { field: 'attendancePercent', operator: 'lt', valueRef: 'settings.attendanceThresholdPct' },
        },
        {
          id: 'n-notify',
          type: 'action',
          label: 'Notify student',
          config: { actionType: 'notification.send_email', template: 'attendance-warning-v1' },
        },
        {
          id: 'n-task',
          type: 'action',
          label: 'Create advisor follow-up task',
          config: { actionType: 'task.create', assigneeRole: 'FACULTY' },
        },
        {
          id: 'n-end',
          type: 'end',
          label: 'Done',
          config: {},
        },
      ],
      edges: [
        { id: 'e1', source: 'n-trigger', target: 'n-check' },
        { id: 'e2', source: 'n-check', target: 'n-notify', conditionBranch: 'true' },
        { id: 'e3', source: 'n-check', target: 'n-end', conditionBranch: 'false' },
        { id: 'e4', source: 'n-notify', target: 'n-task' },
        { id: 'e5', source: 'n-task', target: 'n-end' },
      ],
    },
  },
  {
    slug: 'fee-overdue-reminder',
    title: 'Fee Reminder After Balance Check',
    description:
      'Wait until approaching the due date, re-check remaining balance, and send a reminder if unpaid.',
    graph: {
      name: 'Fee Reminder',
      nodes: [
        {
          id: 'n-trigger',
          type: 'trigger',
          label: 'Invoice issued',
          config: { eventType: 'invoice.issued' },
        },
        {
          id: 'n-delay',
          type: 'delay',
          label: 'Wait until 7 days before due',
          config: { relativeToField: 'dueDate', offsetDays: -7 },
        },
        {
          id: 'n-check',
          type: 'condition',
          label: 'Balance still overdue',
          config: { field: 'balancePaise', operator: 'gt', value: 0 },
        },
        {
          id: 'n-notify',
          type: 'action',
          label: 'Send payment reminder',
          config: { actionType: 'notification.send_email', template: 'fee-reminder-v1' },
        },
        {
          id: 'n-end',
          type: 'end',
          label: 'Done',
          config: {},
        },
      ],
      edges: [
        { id: 'e1', source: 'n-trigger', target: 'n-delay' },
        { id: 'e2', source: 'n-delay', target: 'n-check' },
        { id: 'e3', source: 'n-check', target: 'n-notify', conditionBranch: 'true' },
        { id: 'e4', source: 'n-check', target: 'n-end', conditionBranch: 'false' },
        { id: 'e5', source: 'n-notify', target: 'n-end' },
      ],
    },
  },
  {
    slug: 'result-publication-approval',
    title: 'Result Publication (Approval Gated)',
    description:
      'Requires explicit Examination Controller approval before publishing results and notifying eligible recipients.',
    graph: {
      name: 'Result Publication',
      nodes: [
        {
          id: 'n-trigger',
          type: 'trigger',
          label: 'Marks submitted',
          config: { eventType: 'result.submitted' },
        },
        {
          id: 'n-approve',
          type: 'approval',
          label: 'Exam Controller approval',
          config: { approverRole: 'EXAM_CONTROLLER', escalationHours: 48 },
        },
        {
          id: 'n-publish',
          type: 'action',
          label: 'Publish verified result',
          config: { actionType: 'exam.publish_result' },
        },
        {
          id: 'n-notify',
          type: 'action',
          label: 'Notify eligible students',
          config: { actionType: 'notification.send_push', template: 'result-published-v1' },
        },
        {
          id: 'n-end',
          type: 'end',
          label: 'Done',
          config: {},
        },
      ],
      edges: [
        { id: 'e1', source: 'n-trigger', target: 'n-approve' },
        { id: 'e2', source: 'n-approve', target: 'n-publish', conditionBranch: 'true' },
        { id: 'e3', source: 'n-approve', target: 'n-end', conditionBranch: 'false' },
        { id: 'e4', source: 'n-publish', target: 'n-notify' },
        { id: 'e5', source: 'n-notify', target: 'n-end' },
      ],
    },
  },
];
