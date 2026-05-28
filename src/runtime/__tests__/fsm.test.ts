import { describe, expect, it } from 'vitest';

import { TaskState } from '@protocols/a2a.js';

import {
  ALLOWED_DURABLE_TRANSITIONS,
  DurableTaskState,
  InvalidTaskTransitionError,
  RuntimeTaskRepository,
  TERMINAL_DURABLE_STATES,
  WIRE_STATE_FROM_DURABLE,
  assertCanDurableTransition,
  canDurableTransition,
  wireStateFor,
} from '../fsm.js';

describe('runtime FSM', () => {
  it('exposes all 15 durable states and projects them to wire states', () => {
    expect(Object.keys(WIRE_STATE_FROM_DURABLE)).toHaveLength(15);
    expect(wireStateFor(DurableTaskState.Submitted)).toBe(TaskState.Submitted);
    expect(wireStateFor(DurableTaskState.WaitingOnHuman)).toBe(TaskState.InputRequired);
    expect(wireStateFor(DurableTaskState.WaitingOnTool)).toBe(TaskState.Working);
    expect(wireStateFor(DurableTaskState.Completed)).toBe(TaskState.Completed);
    expect(wireStateFor(DurableTaskState.Canceled)).toBe(TaskState.Canceled);
    expect(wireStateFor(DurableTaskState.Rejected)).toBe(TaskState.Rejected);
  });

  it('flags terminal states correctly', () => {
    expect(TERMINAL_DURABLE_STATES.has(DurableTaskState.Completed)).toBe(true);
    expect(TERMINAL_DURABLE_STATES.has(DurableTaskState.Canceled)).toBe(true);
    expect(TERMINAL_DURABLE_STATES.has(DurableTaskState.Failed)).toBe(true);
    expect(TERMINAL_DURABLE_STATES.has(DurableTaskState.Rejected)).toBe(true);
    expect(TERMINAL_DURABLE_STATES.has(DurableTaskState.Working)).toBe(false);
  });

  it('rejects forbidden transitions', () => {
    expect(canDurableTransition(DurableTaskState.Submitted, DurableTaskState.Working)).toBe(true);
    expect(canDurableTransition(DurableTaskState.Submitted, DurableTaskState.Completed)).toBe(false);
    expect(canDurableTransition(DurableTaskState.Completed, DurableTaskState.Working)).toBe(false);
    expect(() => {
      assertCanDurableTransition(DurableTaskState.Completed, DurableTaskState.Working);
    }).toThrow(InvalidTaskTransitionError);
  });

  it('allows WaitingOnHuman -> Working (HITL resume) and -> Canceled (timeout/cancel)', () => {
    expect(ALLOWED_DURABLE_TRANSITIONS[DurableTaskState.WaitingOnHuman].has(DurableTaskState.Working)).toBe(true);
    expect(ALLOWED_DURABLE_TRANSITIONS[DurableTaskState.WaitingOnHuman].has(DurableTaskState.Canceled)).toBe(true);
    expect(ALLOWED_DURABLE_TRANSITIONS[DurableTaskState.WaitingOnHuman].has(DurableTaskState.Rejected)).toBe(true);
  });

  it('tracks transitions on RuntimeTaskRepository and rejects illegal ones', () => {
    const fixedNow = (() => {
      let i = 0;
      return () => `2025-01-01T00:00:0${i++}Z`;
    })();
    const repo = new RuntimeTaskRepository({ now: fixedNow });
    const created = repo.create({ taskId: 'task-1', tenantId: 'tenant-a', traceId: 'trace-1' });
    expect(created.state).toBe(DurableTaskState.Submitted);
    expect(created.transitions).toHaveLength(1);

    const planning = repo.transition('task-1', {
      toState: DurableTaskState.Planning,
      actor: 'planner',
      reason: 'start planning',
    });
    expect(planning.state).toBe(DurableTaskState.Planning);
    expect(planning.transitions).toHaveLength(2);

    const working = repo.transition('task-1', {
      toState: DurableTaskState.Working,
      actor: 'executor',
      reason: 'plan complete',
    });
    const paused = repo.transition('task-1', {
      toState: DurableTaskState.WaitingOnHuman,
      actor: 'executor',
      reason: 'awaiting approval',
    });
    expect(paused.state).toBe(DurableTaskState.WaitingOnHuman);
    expect(working.state).toBe(DurableTaskState.Working);

    const resumed = repo.resume('task-1', { actor: 'human-1', reason: 'approved' });
    expect(resumed.state).toBe(DurableTaskState.Working);

    expect(() =>
      repo.transition('task-1', {
        toState: DurableTaskState.Submitted,
        actor: 'someone',
        reason: 'cannot go back',
      }),
    ).toThrow(InvalidTaskTransitionError);
  });
});
