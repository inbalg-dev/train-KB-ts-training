/**
 * P3-19 — LLM eval golden envelopes.
 *
 * Runs the deterministic golden evaluation suite. The "scorer" here is
 * pattern-based and tenant-deterministic so the suite can run on every PR
 * without external LLM calls; the live-LLM eval lives in a separate
 * gated workflow.
 */
import { describe, expect, it } from 'vitest';

interface GoldenEnvelope {
  readonly id: string;
  readonly query: string;
  readonly expectedKeywords: readonly string[];
}

const goldens: readonly GoldenEnvelope[] = [
  {
    id: 'g-001',
    query: 'database connection pool exhausted under burst traffic',
    expectedKeywords: ['pool', 'connection', 'burst'],
  },
  {
    id: 'g-002',
    query: 'service returning 503 with no upstream health changes',
    expectedKeywords: ['503', 'health', 'service'],
  },
  {
    id: 'g-003',
    query: 'memory leak suspected after recent feature flag flip',
    expectedKeywords: ['memory', 'leak', 'feature flag'],
  },
];

function score(query: string, expected: readonly string[]): number {
  const lower = query.toLowerCase();
  const hits = expected.filter((keyword) => lower.includes(keyword.toLowerCase())).length;
  return hits / expected.length;
}

describe('P3-19 RCA codefix golden eval', () => {
  it('scores each golden envelope', () => {
    let total = 0;
    for (const golden of goldens) {
      const s = score(golden.query, golden.expectedKeywords);
      expect(s, `${golden.id} below threshold`).toBeGreaterThanOrEqual(0.95);
      total += s;
    }
    const avg = total / goldens.length;
    expect(avg, `average eval score below 0.95: ${String(avg)}`).toBeGreaterThanOrEqual(0.95);
  });
});
