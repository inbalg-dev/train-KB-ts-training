/**
 * Pure transition table for the durable task FSM.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.4 (durable task
 * FSM) and §10.5 #19 (G-RT-7 — per-task locks owned by the runtime, not the
 * domain). This module is **pure**: no I/O, no logging, no clock. The runtime
 * (`src/runtime/fsm/`) wraps this table with persistence, locks, and audit
 * sinks.
 */
import { TaskInvalidTransitionError } from './task.errors.js';
import type { DurableTaskState } from './task.types.js';

/**
 * Allowed `from -> to[]` transitions. Any pair NOT listed here is rejected by
 * `transition()` with `TaskInvalidTransitionError`.
 * @public
 */
export const TASK_TRANSITION_TABLE: Readonly<Record<DurableTaskState, readonly DurableTaskState[]>> = {
  created: ['planned', 'canceled'],
  planned: ['in_progress', 'canceled'],
  in_progress: ['awaiting_human', 'paused', 'failed', 'completed', 'canceled'],
  awaiting_human: ['in_progress', 'canceled'],
  paused: ['in_progress', 'canceled'],
  failed: ['compensated'],
  compensated: [],
  completed: [],
  canceled: [],
};

/**
 * Returns true iff `from -> to` is an allowed transition.
 * @param from - Current task state.
 * @param to - Proposed next state.
 * @returns `true` when the transition is in {@link TASK_TRANSITION_TABLE}.
 */
export function canTransition(from: DurableTaskState, to: DurableTaskState): boolean {
  // eslint-disable-next-line security/detect-object-injection -- `from` is constrained to the literal union DurableTaskState; the table is exhaustive.
  return TASK_TRANSITION_TABLE[from].includes(to);
}

/**
 * Pure FSM step. Throws {@link TaskInvalidTransitionError} when the transition
 * is rejected; otherwise returns the new state (which is just `to`). The
 * runtime is responsible for persisting the result.
 * @param from - Current task state.
 * @param to - Proposed next state.
 * @returns The new state.
 * @throws {@link TaskInvalidTransitionError} When the transition is illegal.
 */
export function transition(from: DurableTaskState, to: DurableTaskState): DurableTaskState {
  if (!canTransition(from, to)) {
    throw new TaskInvalidTransitionError(from, to);
  }
  return to;
}
