/**
 * Task aggregate constants — error codes, audit actions, FSM-related literals.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.4. Audit action codes
 * are stable across the wire (audit consumers depend on them).
 */

/**
 * Audit action codes emitted on task state transitions.
 * @public
 */
export const TASK_AUDIT_ACTIONS = {
  TASK_CREATED: 'task.created',
  TASK_PLANNED: 'task.planned',
  TASK_STARTED: 'task.started',
  TASK_AWAITING_HUMAN: 'task.awaiting_human',
  TASK_PAUSED: 'task.paused',
  TASK_RESUMED: 'task.resumed',
  TASK_FAILED: 'task.failed',
  TASK_COMPENSATED: 'task.compensated',
  TASK_COMPLETED: 'task.completed',
  TASK_CANCELED: 'task.canceled',
} as const;

/**
 * Stable string literal of every audit action code.
 * @public
 */
export type TaskAuditAction = (typeof TASK_AUDIT_ACTIONS)[keyof typeof TASK_AUDIT_ACTIONS];
