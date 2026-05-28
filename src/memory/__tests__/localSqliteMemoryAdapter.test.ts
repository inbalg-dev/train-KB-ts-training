import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { LocalSqliteMemoryAdapter, MemoryTiers } from '../index.js';
import type { MemoryRecordInput } from '../index.js';

const tenantId = 'tenant-a';

describe('P2-02 LocalSqliteMemoryAdapter', () => {
  it('round-trips write, read, compact, and retrieve for all five tiers', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'va-op-memory-'));
    const adapter = new LocalSqliteMemoryAdapter({
      databasePath: path.join(root, 'memory.sqlite'),
    });

    try {
      const records: MemoryRecordInput[] = MemoryTiers.map((tier, index) => ({
        key: `${tier}:fixture`,
        metadata: { index },
        tenantId,
        text: `${tier} memory fixture`,
        tier,
      }));

      for (const record of records) {
        await adapter.write(record);
      }

      await adapter.write({
        key: 'working:fixture',
        metadata: {},
        tenantId: 'tenant-b',
        text: 'isolated tenant fixture',
        tier: 'working',
      });

      const semantic = await adapter.read({
        key: 'semantic:fixture',
        tenantId,
        tier: 'semantic',
      });

      expect(semantic?.text).toBe('semantic memory fixture');
      expect(await adapter.retrieve({ tenantId })).toHaveLength(5);
      expect(await adapter.retrieve({ tenantId, tier: 'working' })).toHaveLength(1);
      expect(await adapter.retrieve({ tenantId: 'tenant-b' })).toHaveLength(1);

      await adapter.compact();

      const afterCompact = await adapter.retrieve({ tenantId });
      expect(afterCompact.map((record) => record.tier).toSorted()).toEqual([...MemoryTiers].toSorted());
      expect(afterCompact.every((record) => record.tenantId === tenantId)).toBe(true);
    } finally {
      adapter.close();
      await rm(root, { force: true, recursive: true });
    }
  });

  it('enforces TTL expiry, soft delete, and tenant erasure', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'va-op-memory-compliance-'));
    let now = new Date('2026-01-01T00:00:00.000Z');
    const adapter = new LocalSqliteMemoryAdapter({
      databasePath: path.join(root, 'memory.sqlite'),
      now: () => now,
    });

    try {
      await adapter.write({
        key: 'ttl',
        metadata: {},
        tenantId,
        text: 'ttl memory',
        tier: 'episodic',
        ttlMs: 1000,
      });
      await adapter.write({
        key: 'soft',
        metadata: {},
        tenantId,
        text: 'soft memory',
        tier: 'episodic',
      });
      await adapter.write({
        key: 'other',
        metadata: {},
        tenantId: 'tenant-b',
        text: 'other tenant memory',
        tier: 'episodic',
      });

      await expect(adapter.read({ key: 'ttl', tenantId, tier: 'episodic' })).resolves.toMatchObject({
        text: 'ttl memory',
      });
      now = new Date('2026-01-01T00:00:01.001Z');
      await expect(adapter.read({ key: 'ttl', tenantId, tier: 'episodic' })).resolves.toBeUndefined();

      await adapter.softDelete({ key: 'soft', tenantId, tier: 'episodic' });
      await expect(adapter.retrieve({ tenantId })).resolves.toHaveLength(0);

      await adapter.eraseTenantMemory({ tenantId: 'tenant-b' });
      await expect(adapter.retrieve({ tenantId: 'tenant-b' })).resolves.toHaveLength(0);
    } finally {
      adapter.close();
      await rm(root, { force: true, recursive: true });
    }
  });
});
