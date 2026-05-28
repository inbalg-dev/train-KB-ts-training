import { describe, expect, it } from 'vitest';

import { evaluateSuite, parityGaps } from '../index.js';

describe('evaluation harness', () => {
  it('passes when score meets threshold', () => {
    const result = evaluateSuite({
      name: 'sample',
      threshold: 0.5,
      cases: [
        { name: 'a', passed: true },
        { name: 'b', passed: false },
      ],
    });
    expect(result.score).toBe(0.5);
    expect(result.passed).toBe(true);
    expect(result.failedCases).toEqual(['b']);
  });

  it('treats empty suites as failed', () => {
    const result = evaluateSuite({ name: 'empty', threshold: 1, cases: [] });
    expect(result.score).toBe(0);
    expect(result.passed).toBe(false);
    expect(result.failedCases).toHaveLength(0);
  });

  it('fails when score below threshold', () => {
    const result = evaluateSuite({
      name: 'strict',
      threshold: 1,
      cases: [
        { name: 'a', passed: true },
        { name: 'b', passed: false },
      ],
    });
    expect(result.passed).toBe(false);
    expect(result.failedCases).toEqual(['b']);
  });
});

describe('parity gaps', () => {
  it('returns capabilities where the user can but the agent cannot', () => {
    const gaps = parityGaps([
      { name: 'ping', userCan: true, agentCan: true },
      { name: 'plan', userCan: true, agentCan: false },
      { name: 'execute', userCan: false, agentCan: true },
    ]);
    expect(gaps).toEqual(['plan']);
  });

  it('returns empty when agent matches user', () => {
    const gaps = parityGaps([
      { name: 'a', userCan: true, agentCan: true },
      { name: 'b', userCan: false, agentCan: false },
    ]);
    expect(gaps).toHaveLength(0);
  });
});
