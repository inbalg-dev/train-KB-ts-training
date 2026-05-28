/**
 * Task aggregate root and value objects.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.4 (durable task
 * state machine), §11.5 (folder shape). The Task is the durable unit of work
 * the agent orchestrates; one Task may have many Runs (each is a re-attempt).
 */
import type { PrincipalId, TaskId, TenantId } from '../identifiers/index.js';

/**
 * Canonical durable task states. The full transition table lives in
 * `task.fsm.ts`. Source: implementation_andrules.md §4.4 + §10.5 #19.
 * @public
 */
export const DurableTaskStates = [
  'created',
  'planned',
  'in_progress',
  'awaiting_human',
  'paused',
  'failed',
  'compensated',
  'completed',
  'canceled',
] as const;

/**
 * Discriminated union of valid task states (literal union).
 * @public
 */
export type DurableTaskState = (typeof DurableTaskStates)[number];

/**
 * Task aggregate root. Optimistic-concurrency `version` is bumped on every
 * persisted transition (see §10.5 #19 / G-RT-7).
 * @public
 */
export interface Task {
  readonly taskId: TaskId;
  readonly tenantId: TenantId;
  readonly principalId: PrincipalId;
  readonly state: DurableTaskState;
  readonly title: string;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}
