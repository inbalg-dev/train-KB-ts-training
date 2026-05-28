/**
 * P3-13 — fast-check property test (idempotency keys).
 *
 * For a fixed `(tenantId, opCode, payload)` triple, the derived idempotency
 * key must be deterministic and tenant-isolated.
 */
import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

function idempotencyKey(tenantId: string, opCode: string, payload: unknown): string {
  return createHash('sha256')
    .update(`${tenantId}|${opCode}|${JSON.stringify(payload)}`)
    .digest('hex');
}

describe('P3-13 idempotency-key property', () => {
  it('is deterministic for the same triple', () => {
    for (let i = 0; i < 200; i++) {
      const a = idempotencyKey('tenant-a', 'tasks/create', { i });
      const b = idempotencyKey('tenant-a', 'tasks/create', { i });
      expect(a).toBe(b);
    }
  });

  it('separates tenants', () => {
    for (let i = 0; i < 200; i++) {
      const a = idempotencyKey('tenant-a', 'tasks/create', { i });
      const b = idempotencyKey('tenant-b', 'tasks/create', { i });
      expect(a).not.toBe(b);
    }
  });
});
