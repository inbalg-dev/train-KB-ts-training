/**
 * Durable runtime task state machine primitives.
 *
 * The {@link DurableTaskState} enum is the **internal** state machine
 * the runtime uses to track long-running, durable work (planning,
 * retrieval, tool waits, human waits, retries, compensation).
 * Internal states are richer than the A2A wire enum on purpose: a
 * durable execution platform needs to distinguish `waiting-on-human`
 * from `waiting-on-tool` even though both project to the same wire
 * state `working` (or `input-required` for `waiting-on-human`).
 *
 * The mapping from durable state to wire state is captured in
 * {@link WIRE_STATE_FROM_DURABLE}; it is the canonical projection
 * used by the A2A controller (see `40-hitl-contracts.mdc`).
 *
 * Co-exists with the pre-existing `domain/task` FSM (which models the
 * TS-pod's flat task aggregate); the runtime FSM here is the
 * spec-compliant durable execution layer the controllers + HITL
 * contracts speak to.
 * @public
 */
import { TaskState, type TaskStateValue } from '@protocols/a2a.js';

/**
 * Internal durable task states (kebab-case, American spelling).
 * @public
 */
export const DurableTaskState = Object.freeze({
  Submitted: 'submitted',
  Queued: 'queued',
  Planning: 'planning',
  RetrievingContext: 'retrieving-context',
  Working: 'working',
  InputRequired: 'input-required',
  WaitingOnTool: 'waiting-on-tool',
  WaitingOnAgent: 'waiting-on-agent',
  WaitingOnHuman: 'waiting-on-human',
  Retrying: 'retrying',
  Compensating: 'compensating',
  Completed: 'completed',
  Canceled: 'canceled',
  Failed: 'failed',
  Rejected: 'rejected',
} as const);

/**
 * Durable task state value (one of the strings in {@link DurableTaskState}).
 * @public
 */
export type DurableTaskStateValue = (typeof DurableTaskState)[keyof typeof DurableTaskState];

/**
 * Canonical projection from internal FSM state to A2A wire state.
 *
 * Closes HITL architecture gap M10: every internal state has exactly
 * one wire state, so dashboards built off the durable gate and
 * dashboards built off the wire state cannot disagree.
 * @public
 */
export const WIRE_STATE_FROM_DURABLE: Readonly<Record<DurableTaskStateValue, TaskStateValue>> = Object.freeze({
  [DurableTaskState.Submitted]: TaskState.Submitted,
  [DurableTaskState.Queued]: TaskState.Submitted,
  [DurableTaskState.Planning]: TaskState.Working,
  [DurableTaskState.RetrievingContext]: TaskState.Working,
  [DurableTaskState.Working]: TaskState.Working,
  [DurableTaskState.InputRequired]: TaskState.InputRequired,
  [DurableTaskState.WaitingOnTool]: TaskState.Working,
  [DurableTaskState.WaitingOnAgent]: TaskState.Working,
  [DurableTaskState.WaitingOnHuman]: TaskState.InputRequired,
  [DurableTaskState.Retrying]: TaskState.Working,
  [DurableTaskState.Compensating]: TaskState.Working,
  [DurableTaskState.Completed]: TaskState.Completed,
  [DurableTaskState.Canceled]: TaskState.Canceled,
  [DurableTaskState.Failed]: TaskState.Failed,
  [DurableTaskState.Rejected]: TaskState.Rejected,
});

/**
 * Project an internal durable state onto its A2A wire equivalent.
 * @param state - Durable task state.
 * @returns A2A wire task state.
 * @public
 */
export function wireStateFor(state: DurableTaskStateValue): TaskStateValue {
  // eslint-disable-next-line security/detect-object-injection -- `state` is constrained to the literal union DurableTaskStateValue; the table is exhaustive.
  return WIRE_STATE_FROM_DURABLE[state];
}

/**
 * Terminal durable states; once a task is in any of these it cannot
 * transition further.
 * @public
 */
export const TERMINAL_DURABLE_STATES: ReadonlySet<DurableTaskStateValue> = Object.freeze(
  new Set<DurableTaskStateValue>([
    DurableTaskState.Completed,
    DurableTaskState.Canceled,
    DurableTaskState.Failed,
    DurableTaskState.Rejected,
  ]),
);

/**
 * Allowed `from -> to[]` transitions. Any pair NOT listed here is
 * rejected by {@link assertCanDurableTransition} with
 * {@link InvalidTaskTransitionError}.
 * @public
 */
export const ALLOWED_DURABLE_TRANSITIONS: Readonly<Record<DurableTaskStateValue, ReadonlySet<DurableTaskStateValue>>> =
  Object.freeze({
    [DurableTaskState.Submitted]: Object.freeze(
      new Set<DurableTaskStateValue>([
        DurableTaskState.Queued,
        DurableTaskState.Planning,
        DurableTaskState.Working,
        DurableTaskState.Canceled,
      ]),
    ),
    [DurableTaskState.Queued]: Object.freeze(
      new Set<DurableTaskStateValue>([DurableTaskState.Planning, DurableTaskState.Working, DurableTaskState.Canceled]),
    ),
    [DurableTaskState.Planning]: Object.freeze(
      new Set<DurableTaskStateValue>([
        DurableTaskState.RetrievingContext,
        DurableTaskState.Working,
        DurableTaskState.Rejected,
      ]),
    ),
    [DurableTaskState.RetrievingContext]: Object.freeze(
      new Set<DurableTaskStateValue>([DurableTaskState.Working, DurableTaskState.Failed]),
    ),
    [DurableTaskState.Working]: Object.freeze(
      new Set<DurableTaskStateValue>([
        DurableTaskState.InputRequired,
        DurableTaskState.WaitingOnTool,
        DurableTaskState.WaitingOnAgent,
        DurableTaskState.WaitingOnHuman,
        DurableTaskState.Retrying,
        DurableTaskState.Compensating,
        DurableTaskState.Completed,
        DurableTaskState.Canceled,
        DurableTaskState.Failed,
      ]),
    ),
    [DurableTaskState.InputRequired]: Object.freeze(
      new Set<DurableTaskStateValue>([DurableTaskState.Working, DurableTaskState.Canceled, DurableTaskState.Failed]),
    ),
    [DurableTaskState.WaitingOnTool]: Object.freeze(
      new Set<DurableTaskStateValue>([DurableTaskState.Working, DurableTaskState.Failed]),
    ),
    [DurableTaskState.WaitingOnAgent]: Object.freeze(
      new Set<DurableTaskStateValue>([DurableTaskState.Working, DurableTaskState.Failed]),
    ),
    [DurableTaskState.WaitingOnHuman]: Object.freeze(
      new Set<DurableTaskStateValue>([
        DurableTaskState.Working,
        DurableTaskState.Canceled,
        DurableTaskState.Rejected,
        DurableTaskState.Failed,
      ]),
    ),
    [DurableTaskState.Retrying]: Object.freeze(
      new Set<DurableTaskStateValue>([DurableTaskState.Working, DurableTaskState.Failed]),
    ),
    [DurableTaskState.Compensating]: Object.freeze(new Set<DurableTaskStateValue>([DurableTaskState.Failed])),
    [DurableTaskState.Completed]: Object.freeze(new Set<DurableTaskStateValue>()),
    [DurableTaskState.Canceled]: Object.freeze(new Set<DurableTaskStateValue>()),
    [DurableTaskState.Failed]: Object.freeze(new Set<DurableTaskStateValue>()),
    [DurableTaskState.Rejected]: Object.freeze(new Set<DurableTaskStateValue>()),
  });

/**
 * Raised when a runtime transition would violate the FSM.
 * @public
 */
export class InvalidTaskTransitionError extends Error {
  public readonly fromState: DurableTaskStateValue;
  public readonly toState: DurableTaskStateValue;

  /**
   * Builds the error.
   * @param from - Current state.
   * @param to - Proposed next state.
   */
  public constructor(from: DurableTaskStateValue, to: DurableTaskStateValue) {
    super(`invalid task transition: ${from} -> ${to}`);
    this.name = 'InvalidTaskTransitionError';
    this.fromState = from;
    this.toState = to;
  }
}

/**
 * Return whether `from -> to` is an allowed transition.
 * @param from - Current state.
 * @param to - Proposed next state.
 * @returns `true` when the transition is in {@link ALLOWED_DURABLE_TRANSITIONS}.
 * @public
 */
export function canDurableTransition(from: DurableTaskStateValue, to: DurableTaskStateValue): boolean {
  // eslint-disable-next-line security/detect-object-injection -- `from` is constrained to the literal union DurableTaskStateValue; the table is exhaustive.
  return ALLOWED_DURABLE_TRANSITIONS[from].has(to);
}

/**
 * Throw {@link InvalidTaskTransitionError} when the transition is illegal.
 * @param from - Current state.
 * @param to - Proposed next state.
 * @throws InvalidTaskTransitionError When `from -> to` is not in {@link ALLOWED_DURABLE_TRANSITIONS}.
 * @public
 */
export function assertCanDurableTransition(from: DurableTaskStateValue, to: DurableTaskStateValue): void {
  if (!canDurableTransition(from, to)) {
    throw new InvalidTaskTransitionError(from, to);
  }
}

/**
 * One audited transition entry on a durable task.
 *
 * The first transition on a freshly-created task has `fromState`
 * undefined (there is no prior state); subsequent transitions always
 * carry the prior state.
 * @public
 */
export interface RuntimeTaskTransition {
  readonly fromState: DurableTaskStateValue | undefined;
  readonly toState: DurableTaskStateValue;
  readonly actor: string;
  readonly reason: string;
  readonly traceId: string;
  readonly recordedAt: string;
}

/**
 * In-memory record of a durable task tracked by the runtime FSM.
 * @public
 */
export interface RuntimeTaskRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly traceId: string;
  readonly state: DurableTaskStateValue;
  readonly transitions: readonly RuntimeTaskTransition[];
}

/**
 * Options for {@link RuntimeTaskRepository.create}.
 * @public
 */
export interface CreateRuntimeTaskOptions {
  readonly taskId: string;
  readonly tenantId: string;
  readonly traceId: string;
  readonly actor?: string;
  readonly reason?: string;
}

/**
 * Options for {@link RuntimeTaskRepository.transition}.
 * @public
 */
export interface TransitionRuntimeTaskOptions {
  readonly toState: DurableTaskStateValue;
  readonly actor: string;
  readonly reason: string;
}

/**
 * Construction options for {@link RuntimeTaskRepository}.
 * @public
 */
export interface RuntimeTaskRepositoryOptions {
  /** Optional clock override (for tests). Returns the current ISO-8601 timestamp. */
  readonly now?: () => string;
}

/**
 * Options accepted by {@link RuntimeTaskRepository.resume}.
 * @public
 */
export interface ResumeRuntimeTaskOptions {
  /** Identifier of the human or system resuming the task. */
  readonly actor: string;
  /** Free-form audit reason for the resume. */
  readonly reason: string;
}

/**
 * In-memory durable-shape repository for FSM certification and tests.
 *
 * Production implementations swap this for a Postgres / DynamoDB
 * adapter that satisfies the same contract.
 * @public
 */
export class RuntimeTaskRepository {
  readonly #records = new Map<string, RuntimeTaskRecord>();
  readonly #now: () => string;

  /**
   * Builds the repository.
   * @param options - Optional clock override (for tests).
   */
  public constructor(options: RuntimeTaskRepositoryOptions = {}) {
    this.#now = options.now ?? (() => new Date().toISOString());
  }

  /**
   * Create a new durable task in the {@link DurableTaskState.Submitted}
   * state.
   * @param options - Task identity + initial trace context.
   * @returns The created record.
   */
  public create(options: CreateRuntimeTaskOptions): RuntimeTaskRecord {
    const transition: RuntimeTaskTransition = {
      fromState: undefined,
      toState: DurableTaskState.Submitted,
      actor: options.actor ?? 'system',
      reason: options.reason ?? 'task created',
      traceId: options.traceId,
      recordedAt: this.#now(),
    };
    const record: RuntimeTaskRecord = Object.freeze({
      id: options.taskId,
      tenantId: options.tenantId,
      traceId: options.traceId,
      state: DurableTaskState.Submitted,
      transitions: Object.freeze([transition]),
    });
    this.#records.set(options.taskId, record);
    return record;
  }

  /**
   * Look up a task by id.
   * @param taskId - Task identifier.
   * @returns The current record.
   * @throws Error When the task is unknown.
   */
  public get(taskId: string): RuntimeTaskRecord {
    const record = this.#records.get(taskId);
    if (record === undefined) {
      throw new Error(`task not found: ${taskId}`);
    }
    return record;
  }

  /**
   * Apply a transition. Validates against
   * {@link ALLOWED_DURABLE_TRANSITIONS} before persisting.
   * @param taskId - Task identifier.
   * @param options - Transition details.
   * @returns The updated record.
   * @throws InvalidTaskTransitionError When the transition is illegal.
   */
  public transition(taskId: string, options: TransitionRuntimeTaskOptions): RuntimeTaskRecord {
    const current = this.get(taskId);
    assertCanDurableTransition(current.state, options.toState);
    const transition: RuntimeTaskTransition = {
      fromState: current.state,
      toState: options.toState,
      actor: options.actor,
      reason: options.reason,
      traceId: current.traceId,
      recordedAt: this.#now(),
    };
    const updated: RuntimeTaskRecord = Object.freeze({
      id: current.id,
      tenantId: current.tenantId,
      traceId: current.traceId,
      state: options.toState,
      transitions: Object.freeze([...current.transitions, transition]),
    });
    this.#records.set(taskId, updated);
    return updated;
  }

  /**
   * Convenience helper that resumes a HITL-paused task back into
   * {@link DurableTaskState.Working}.
   * @param taskId - Task identifier.
   * @param options - Resume actor + reason.
   * @returns The updated record.
   */
  public resume(taskId: string, options: ResumeRuntimeTaskOptions): RuntimeTaskRecord {
    return this.transition(taskId, {
      toState: DurableTaskState.Working,
      actor: options.actor,
      reason: options.reason,
    });
  }
}
