/**
 * Typed error subclasses for the Task aggregate.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.4. Errors are
 * deterministic (constructor args determine `.message` exactly) so audit
 * trails compare cleanly across runs.
 */
import type { DurableTaskState } from './task.types.js';

/**
 * Base class for every Task domain error. Carries a stable `code` for the
 * runtime envelope mapper (§4.4 envelope helpers).
 * @public
 */
export abstract class TaskDomainError extends Error {
  public abstract readonly code: string;
  public override readonly name: string = 'TaskDomainError';
}

/**
 * Thrown when an FSM transition is not in the allowed transition table.
 * @public
 */
export class TaskInvalidTransitionError extends TaskDomainError {
  public override readonly code = 'TASK_INVALID_TRANSITION';
  public override readonly name = 'TaskInvalidTransitionError';
  /**
   * Constructs the error.
   * @param from - Current state.
   * @param to - Attempted next state.
   * @returns Domain error instance whose `.message` is deterministic.
   */
  public constructor(from: DurableTaskState, to: DurableTaskState) {
    super(`Invalid task transition: ${from} → ${to}`);
  }
}

/**
 * Thrown when an optimistic-concurrency CAS write loses the race
 * (the row's `version` no longer matches what the caller staged).
 * @public
 */
export class TaskVersionMismatchError extends TaskDomainError {
  public override readonly code = 'TASK_VERSION_MISMATCH';
  public override readonly name = 'TaskVersionMismatchError';
  /**
   * Constructs the error.
   * @param expected - Version the caller staged.
   * @param actual - Version the persisted row currently carries.
   * @returns Domain error instance whose `.message` is deterministic.
   */
  public constructor(expected: number, actual: number) {
    super(`Task version mismatch: expected v${String(expected)}, found v${String(actual)}`);
  }
}
