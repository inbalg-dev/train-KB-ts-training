/**
 * Unit tests for the pure Task FSM.
 * @remarks Acceptance for P1-04 / P1-05 / G-RT-7: every transition listed
 * in the table is reachable; every transition NOT listed throws.
 */
import { describe, expect, it } from 'vitest';

import {
  DurableTaskStates,
  TASK_TRANSITION_TABLE,
  TaskInvalidTransitionError,
  canTransition,
  transition,
} from '../index.js';
import type { DurableTaskState } from '../index.js';

describe('TaskFSM transition table', () => {
  it('exposes a closed transition table for every state', () => {
    for (const state of DurableTaskStates) {
      expect(TASK_TRANSITION_TABLE[state]).toBeDefined();
    }
  });

  it('canTransition returns true for every documented edge', () => {
    for (const from of DurableTaskStates) {
      for (const to of TASK_TRANSITION_TABLE[from]) {
        expect(canTransition(from, to)).toBe(true);
      }
    }
  });

  it('canTransition returns false for every unlisted edge', () => {
    const illegalEdges: { from: DurableTaskState; to: DurableTaskState }[] = [];
    for (const from of DurableTaskStates) {
      const allowed = new Set<DurableTaskState>(TASK_TRANSITION_TABLE[from]);
      for (const to of DurableTaskStates) {
        if (!allowed.has(to)) {
          illegalEdges.push({ from, to });
        }
      }
    }
    for (const edge of illegalEdges) {
      expect(canTransition(edge.from, edge.to)).toBe(false);
    }
  });

  it('transition returns the new state when the edge is legal', () => {
    expect(transition('created', 'planned')).toBe('planned');
    expect(transition('planned', 'in_progress')).toBe('in_progress');
    expect(transition('in_progress', 'completed')).toBe('completed');
  });

  it('transition throws TaskInvalidTransitionError for illegal edges', () => {
    expect(() => transition('completed', 'in_progress')).toThrow(TaskInvalidTransitionError);
    expect(() => transition('canceled', 'completed')).toThrow(TaskInvalidTransitionError);
  });

  it('terminal states have no outgoing transitions', () => {
    expect(TASK_TRANSITION_TABLE.completed).toEqual([]);
    expect(TASK_TRANSITION_TABLE.canceled).toEqual([]);
    expect(TASK_TRANSITION_TABLE.compensated).toEqual([]);
  });
});
