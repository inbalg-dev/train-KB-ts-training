/**
 * `TaskRepository` port — durable task storage.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.4. Implementations
 * (`@adapters/tasks/inMemoryTaskRepository`,
 * `@adapters/tasks/sqliteTaskRepository`) must enforce optimistic concurrency
 * via the `version` column (G-RT-7). The contract test in
 * `tests/contract/ports.shape.test.ts` (P1-04 acceptance) freezes the symbol
 * surface so adapters can't drift.
 */
import type { DurableTaskState, Task, TaskId, TenantId } from '@domain/index.js';

/**
 * Filter passed to `TaskRepository.list()`.
 * @public
 */
export interface TaskListFilter {
  readonly tenantId: TenantId;
  readonly state?: DurableTaskState;
  readonly limit?: number;
}

/**
 * Durable task storage port.
 * @public
 */
export interface TaskRepository {
  /**
   * Persists a fresh task at version 1.
   * @param task - Task aggregate to persist.
   * @returns Resolves when the task is durable.
   */
  save: (task: Task) => Promise<void>;

  /**
   * Fetches a single task by id within a tenant scope.
   * @param tenantId - Tenant scoping key.
   * @param taskId - Task identifier.
   * @returns The task, or `undefined` when no task matches.
   */
  findById: (tenantId: TenantId, taskId: TaskId) => Promise<Task | undefined>;

  /**
   * Atomic CAS state transition. Throws `TaskVersionMismatchError` when the
   * persisted `version` no longer matches `expectedVersion`.
   * @param taskId - Task to mutate.
   * @param expectedVersion - Version the caller saw.
   * @param nextState - Target state.
   * @returns The new task aggregate (with `version + 1`).
   * @throws Domain `TaskVersionMismatchError` on lost race.
   */
  transition: (taskId: TaskId, expectedVersion: number, nextState: DurableTaskState) => Promise<Task>;

  /**
   * Tenant-scoped list with optional state filter.
   * @param filter - Filter spec.
   * @returns Matching tasks (newest first).
   */
  list: (filter: TaskListFilter) => Promise<readonly Task[]>;
}
