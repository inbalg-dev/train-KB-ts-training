import { describe, expect, it } from 'vitest';

import { REQUIRED_MANNERS_EVENTS, ResponseStyle, evaluateMannersEvents, responseStyle } from '../index.js';

describe('manners policy', () => {
  it('answers directly when fulfillable and no escalation', () => {
    expect(responseStyle({ canFulfill: true, needsEscalation: false })).toBe(ResponseStyle.AnswerDirectly);
  });

  it('acknowledges and escalates when fulfillable but escalation needed', () => {
    expect(responseStyle({ canFulfill: true, needsEscalation: true })).toBe(ResponseStyle.AcknowledgeAndEscalate);
  });

  it('refuses with reason when not fulfillable and no escalation needed', () => {
    expect(responseStyle({ canFulfill: false, needsEscalation: false })).toBe(ResponseStyle.RefuseWithReason);
  });

  it('refuses and escalates when not fulfillable and escalation needed', () => {
    expect(responseStyle({ canFulfill: false, needsEscalation: true })).toBe(ResponseStyle.RefuseAndEscalate);
  });
});

describe('manners evaluator', () => {
  it('lists all seven required event kinds', () => {
    expect(REQUIRED_MANNERS_EVENTS).toHaveLength(7);
    expect(REQUIRED_MANNERS_EVENTS).toContain('capability_declared');
    expect(REQUIRED_MANNERS_EVENTS).toContain('attributed');
  });

  it('reports perfect score when every required kind is present with detail', () => {
    const events = REQUIRED_MANNERS_EVENTS.map((kind) => ({ kind, detail: `${kind}-detail` }));
    const result = evaluateMannersEvents(events);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(1);
    expect(result.missing).toHaveLength(0);
  });

  it('drops events without details', () => {
    const result = evaluateMannersEvents([{ kind: 'capability_declared', detail: '' }]);
    expect(result.missing).toContain('capability_declared');
  });

  it('reports partial score and missing kinds', () => {
    const result = evaluateMannersEvents([
      { kind: 'capability_declared', detail: 'declared X' },
      { kind: 'acknowledged', detail: 'ack' },
    ]);
    expect(result.passed).toBe(false);
    expect(result.score).toBeCloseTo(2 / 7, 6);
    expect(result.missing).toContain('attributed');
    expect(result.missing).toContain('human_escalated');
  });
});
