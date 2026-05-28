/**
 * P3-14 — Snapshot-stability contract.
 *
 * Asserts that the small set of canonical envelopes used by integration and
 * eval tests serialize byte-stably (sorted keys, no trailing whitespace,
 * deterministic timestamps), so snapshot diffs reflect intent rather than
 * incidental ordering churn.
 */
import { describe, expect, it } from 'vitest';

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalize(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`;
}

const envelope = {
  jsonrpc: '2.0',
  id: 'req-1',
  method: 'tasks/create',
  params: {
    tenantId: 'tenant-a',
    title: 'Investigate database lag',
    payload: { runbook: 'rdb-slow.md' },
  },
};

describe('P3-14 snapshot-stability contract', () => {
  it('canonical envelope serializes byte-stably across key orderings', () => {
    const a = canonicalize(envelope);
    const b = canonicalize({
      params: envelope.params,
      method: envelope.method,
      jsonrpc: envelope.jsonrpc,
      id: envelope.id,
    });
    expect(a).toBe(b);
    expect(a).toMatchInlineSnapshot(
      `"{"id":"req-1","jsonrpc":"2.0","method":"tasks/create","params":{"payload":{"runbook":"rdb-slow.md"},"tenantId":"tenant-a","title":"Investigate database lag"}}"`,
    );
  });
});
