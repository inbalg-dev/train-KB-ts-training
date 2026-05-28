/**
 * Task feature barrel — aggregate root, audit constants, errors, FSM.
 * @public
 */
export { TASK_AUDIT_ACTIONS } from './task.constants.js';
export type { TaskAuditAction } from './task.constants.js';
export { TaskDomainError, TaskInvalidTransitionError, TaskVersionMismatchError } from './task.errors.js';
export { TASK_TRANSITION_TABLE, canTransition, transition } from './task.fsm.js';
export { DurableTaskStates } from './task.types.js';
export type { DurableTaskState, Task } from './task.types.js';
