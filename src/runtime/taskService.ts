/**
 * `TaskService` — orchestrates the durable-task FSM around a long-running
 * background executor.
 *
 * Provides the application logic behind the A2A `tasks/create` and
 * `tasks/get` JSON-RPC methods:
 *
 * - `create()` persists a fresh `Task` in state `created`, returns the
 *   persisted aggregate immediately, then in the background drives
 *   `created -> planned -> in_progress -> completed|failed` while
 *   invoking the supplied `executor` callback.
 * - `get()` returns the current `Task` plus (when present) the
 *   executor's terminal `TaskResultRecord` — the orchestrator output
 *   on success or the captured error message on failure.
 *
 * The FSM persistence is delegated to a `TaskRepository`; this class
 * carries no I/O of its own beyond the executor it owns.
 *
 * No Fastify, no JSON-RPC, no policy here — those concerns sit in
 * `tasksRegistry.ts` on top of this service.
 * @public
 */
import { randomUUID } from 'node:crypto';

import type { Task, TaskId, TenantId } from '@domain/index.js';
import type { PrincipalId } from '@domain/index.js';
import type { TaskRepository } from '@ports/index.js';

/**
 * Identifying envelope of a task as observed by callers.
 * @public
 */
export interface TaskRecord {
  readonly taskId: string;
  readonly tenantId: string;
  readonly principalId: string;
  readonly state: Task['state'];
  readonly title: string;
  readonly kind: string;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Side-table record stashing the executor's terminal output / error.
 * @public
 */
export interface TaskResultRecord {
  readonly output?: string;
  readonly error?: string;
  readonly completedAt: string;
}

/**
 * Inbound arguments accepted by `TaskService.create`.
 * @public
 */
export interface TaskCreateInput {
  readonly tenantId: string;
  readonly principalId: string;
  readonly title: string;
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
}

/**
 * Inbound arguments accepted by `TaskService.get`.
 * @public
 */
export interface TaskGetInput {
  readonly tenantId: string;
  readonly taskId: string;
}

/**
 * Payload passed to the executor callback.
 * @public
 */
export interface TaskExecutorContext {
  readonly taskId: string;
  readonly tenantId: string;
  readonly principalId: string;
  readonly title: string;
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
}

/**
 * Background-executor callback contract. Returns the executor's textual
 * output (which is stored verbatim in {@link TaskResultRecord.output}).
 * @public
 */
export type TaskExecutor = (context: TaskExecutorContext) => Promise<string>;

/**
 * Result envelope returned from `TaskService.get`.
 * @public
 */
export interface TaskGetResult {
  readonly task: TaskRecord;
  readonly result?: TaskResultRecord;
}

/**
 * Construction options for {@link TaskService}.
 * @public
 */
export interface TaskServiceOptions {
  readonly repository: TaskRepository;
  readonly executor: TaskExecutor;
  /**
   * Clock for `createdAt` / `updatedAt` stamps. Defaults to `() => new Date()`.
   */
  readonly clock?: () => Date;
  /**
   * Task-id generator. Defaults to `randomUUID()`.
   */
  readonly idGenerator?: () => string;
  /**
   * Whether the background executor should be awaited (testing) or
   * scheduled with `queueMicrotask`. Defaults to `false` (true async).
   */
  readonly awaitExecutorInline?: boolean;
}

/**
 * Long-running task service driving the durable-task FSM.
 * @public
 */
export class TaskService {
  readonly #repository: TaskRepository;
  readonly #executor: TaskExecutor;
  readonly #clock: () => Date;
  readonly #idGenerator: () => string;
  readonly #awaitInline: boolean;
  readonly #kinds = new Map<string, string>();
  readonly #tenants = new Map<string, string>();
  readonly #results = new Map<string, TaskResultRecord>();
  readonly #pending = new Map<string, Promise<void>>();

  /**
   * Builds the service.
   * @param options - Dependency bundle.
   */
  public constructor(options: TaskServiceOptions) {
    this.#repository = options.repository;
    this.#executor = options.executor;
    this.#clock = options.clock ?? ((): Date => new Date());
    this.#idGenerator = options.idGenerator ?? ((): string => randomUUID());
    this.#awaitInline = options.awaitExecutorInline ?? false;
  }

  /**
   * Persists a fresh task at version 1, schedules the background
   * executor, returns the task envelope immediately.
   * @param input - Inbound `tasks/create` params.
   * @returns The persisted task envelope (state `created`).
   */
  public async create(input: TaskCreateInput): Promise<TaskRecord> {
    const taskId = this.#idGenerator();
    const now = this.#clock().toISOString();
    const task: Task = {
      taskId: taskId as TaskId,
      tenantId: input.tenantId as TenantId,
      principalId: input.principalId as PrincipalId,
      state: 'created',
      title: input.title,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    await this.#repository.save(task);
    this.#kinds.set(taskId, input.kind);
    this.#tenants.set(taskId, input.tenantId);

    const context: TaskExecutorContext = {
      taskId,
      tenantId: input.tenantId,
      principalId: input.principalId,
      title: input.title,
      kind: input.kind,
      params: input.params,
    };

    const run = this.#runBackground(task, context);
    this.#pending.set(taskId, run);
    if (this.#awaitInline) {
      await run;
    }

    return this.#toRecord(task, input.kind);
  }

  /**
   * Looks up a task envelope plus any terminal result.
   * @param input - Inbound `tasks/get` params.
   * @returns The envelope + optional result.
   * @throws Error when the task is not visible to the supplied tenant.
   */
  public async get(input: TaskGetInput): Promise<TaskGetResult> {
    const task = await this.#repository.findById(input.tenantId as TenantId, input.taskId as TaskId);
    if (task === undefined) {
      throw new Error(`Task not found: ${input.taskId}`);
    }
    const result = this.#results.get(input.taskId);
    const kind = this.#kinds.get(input.taskId) ?? 'unknown';
    return result === undefined ? { task: this.#toRecord(task, kind) } : { task: this.#toRecord(task, kind), result };
  }

  /**
   * Test helper: wait for the background executor of a given task to
   * finish (no-op when the task is unknown or already done).
   * @param taskId - Task identifier.
   * @returns Resolves when the background work settles.
   */
  public async waitForCompletion(taskId: string): Promise<void> {
    const pending = this.#pending.get(taskId);
    if (pending !== undefined) {
      await pending;
    }
  }

  async #runBackground(initialTask: Task, context: TaskExecutorContext): Promise<void> {
    const taskId = initialTask.taskId;
    try {
      console.log(`[tasks] taskId=${taskId} state=created -> planned`);
      const planned = await this.#repository.transition(taskId, initialTask.version, 'planned');
      console.log(`[tasks] taskId=${taskId} state=planned -> in_progress`);
      const inProgress = await this.#repository.transition(taskId, planned.version, 'in_progress');

      console.log(`[tasks] taskId=${taskId} background-executor: invoking`);
      const output = await this.#executor(context);
      console.log(`[tasks] taskId=${taskId} background-executor: output="${output}"`);

      this.#results.set(taskId, {
        output,
        completedAt: this.#clock().toISOString(),
      });
      await this.#repository.transition(taskId, inProgress.version, 'completed');
      console.log(`[tasks] taskId=${taskId} state=in_progress -> completed`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`[tasks] taskId=${taskId} background-executor failed: ${message}`);
      this.#results.set(taskId, {
        error: message,
        completedAt: this.#clock().toISOString(),
      });
      await this.#failGracefully(taskId);
    } finally {
      this.#pending.delete(taskId);
    }
  }

  async #failGracefully(taskId: string): Promise<void> {
    try {
      const tenantId = this.#tenants.get(taskId);
      if (tenantId === undefined) {
        return;
      }
      const current = await this.#repository.findById(tenantId as TenantId, taskId as TaskId);
      if (current === undefined) {
        return;
      }
      if (current.state === 'in_progress') {
        await this.#repository.transition(taskId as TaskId, current.version, 'failed');
      }
    } catch {
      // best effort; the failed-state record is already in #results
    }
  }

  #toRecord(task: Task, kind: string): TaskRecord {
    return {
      taskId: task.taskId,
      tenantId: task.tenantId,
      principalId: task.principalId,
      state: task.state,
      title: task.title,
      kind,
      version: task.version,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    };
  }
}
