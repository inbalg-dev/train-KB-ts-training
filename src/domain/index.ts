/**
 * Domain layer barrel — pure aggregate roots, value objects, branded scalars.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §11.5. This layer
 * MUST NOT import from `@adapters/`, `@runtime/`, `@controllers/`,
 * `@application/`, or `@sdk/`. Enforced by `dependency-cruiser`
 * `domain-pure` rule and `import-x/no-restricted-paths`.
 */
export type { ArtifactId, Branded, PrincipalId, RunId, TaskId, TenantId, ToolId } from './identifiers/index.js';
export {
  ArtifactIdSchema,
  PrincipalIdSchema,
  RunIdSchema,
  TaskIdSchema,
  TenantIdSchema,
  ToolIdSchema,
} from './identifiers/index.js';
export {
  DurableTaskStates,
  TASK_AUDIT_ACTIONS,
  TASK_TRANSITION_TABLE,
  TaskDomainError,
  TaskInvalidTransitionError,
  TaskVersionMismatchError,
  canTransition,
  transition,
} from './task/index.js';
export type { DurableTaskState, Task, TaskAuditAction } from './task/index.js';
