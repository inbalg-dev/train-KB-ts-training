/**
 * In-memory `TaskRepository` adapter.
 *
 * Process-local implementation of the `@ports/TaskRepository` contract.
 * Backed by a `Map<string, Task>` keyed by `taskId`, with tenant
 * scoping enforced on every read path and optimistic-concurrency CAS
 * (`expectedVersion`) enforced on the `transition` method. The
 * state-machine legality check is delegated to the pure FSM in
 * `@domain/task` (`transition()` throws `TaskInvalidTransitionError`
 * on illegal edges); this adapter owns only persistence + version
 * bookkeeping.
 *
 * Intended for tests, local development, and the in-process A2A demo
 * (`scripts/runHelloAgentViaA2A.ts`).
 * @public
 */
import { TaskVersionMismatchError, transition as fsmTransition } from '@domain/index.js';
import type { DurableTaskState, Task, TaskId, TenantId } from '@domain/index.js';
import type { TaskListFilter, TaskRepository } from '@ports/index.js';

/**
 * Construction options for {@link InMemoryTaskRepository}.
 * @public
 */
export interface InMemoryTaskRepositoryOptions {
  /**
   * Clock used to stamp `updatedAt` on every successful CAS transition.
   * Defaults to `() => new Date()`.
   */
  readonly clock?: () => Date;
}

/**
 * Process-local `TaskRepository` backed by a `Map<TaskId, Task>`.
 * @public
 */
export class InMemoryTaskRepository implements TaskRepository {
  readonly #tasks = new Map<string, Task>();
  readonly #clock: () => Date;

  /**
   * Builds a fresh repository.
   * @param options - Optional clock override.
   */
  public constructor(options: InMemoryTaskRepositoryOptions = {}) {
    this.#clock = options.clock ?? ((): Date => new Date());
  }

  /**
   * Persists a fresh task. The caller MUST supply `version === 1`;
   * subsequent writes go through {@link transition}.
   * @param task - Task aggregate to persist.
   * @returns Resolves once stored.
   * @throws Error when a task with the same id already exists.
   */
  public save(task: Task): Promise<void> {
    if (this.#tasks.has(task.taskId)) {
      throw new Error(`Task already exists: ${task.taskId}`);
    }
    this.#tasks.set(task.taskId, task);
    return Promise.resolve();
  }

  /**
   * Tenant-scoped lookup.
   * @param tenantId - Tenant scoping key.
   * @param taskId - Task identifier.
   * @returns The task, or `undefined` when no task matches.
   */
  public findById(tenantId: TenantId, taskId: TaskId): Promise<Task | undefined> {
    const task = this.#tasks.get(taskId);
    if (task?.tenantId !== tenantId) {
      // eslint-disable-next-line unicorn/no-useless-undefined -- typed Promise.resolve<T | undefined>(undefined) needs the explicit value to widen.
      return Promise.resolve<Task | undefined>(undefined);
    }
    return Promise.resolve(task);
  }

  /**
   * Atomic CAS state transition. FSM legality goes through
   * `@domain/task.transition` (throws `TaskInvalidTransitionError` on
   * illegal edges). The version check throws
   * {@link TaskVersionMismatchError} on a lost race.
   * @param taskId - Task to mutate.
   * @param expectedVersion - Version the caller staged.
   * @param nextState - Target state.
   * @returns New task aggregate (`version + 1`, fresh `updatedAt`).
   * @throws Error When the task is not found.
   * @throws {@link TaskVersionMismatchError} When `expectedVersion` lags.
   */
  public transition(taskId: TaskId, expectedVersion: number, nextState: DurableTaskState): Promise<Task> {
    const current = this.#tasks.get(taskId);
    if (current === undefined) {
      throw new Error(`Task not found: ${taskId}`);
    }
    if (current.version !== expectedVersion) {
      throw new TaskVersionMismatchError(expectedVersion, current.version);
    }
    fsmTransition(current.state, nextState);
    const next: Task = {
      ...current,
      state: nextState,
      version: current.version + 1,
      updatedAt: this.#clock().toISOString(),
    };
    this.#tasks.set(taskId, next);
    return Promise.resolve(next);
  }

  /**
   * Tenant-scoped list, newest first by `updatedAt`.
   * @param filter - Filter spec.
   * @returns Matching tasks.
   */
  public list(filter: TaskListFilter): Promise<readonly Task[]> {
    const matches: Task[] = [];
    for (const task of this.#tasks.values()) {
      if (task.tenantId !== filter.tenantId) {
        continue;
      }
      if (filter.state !== undefined && task.state !== filter.state) {
        continue;
      }
      matches.push(task);
    }
    matches.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    if (filter.limit !== undefined && filter.limit > 0 && matches.length > filter.limit) {
      return Promise.resolve(matches.slice(0, filter.limit));
    }
    return Promise.resolve(matches);
  }
}
