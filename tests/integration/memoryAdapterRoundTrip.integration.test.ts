/**
 * P3-16 — Integration round-trip: write → retrieve → soft-delete on the
 * `LocalSqliteMemoryAdapter`. Exercises the better-sqlite3 native binding,
 * fs path resolution, and the TTL/soft-delete columns.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { LocalSqliteMemoryAdapter } from '@memory/index.js';
import { afterEach, describe, expect, it } from 'vitest';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { force: true, recursive: true });
  }
});

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'va-op-int-'));
  tempDirs.push(dir);
  return dir;
}

describe('P3-16 memory adapter integration round-trip', () => {
  it('writes, retrieves, soft-deletes, and erases tenant memory', async () => {
    const dir = await makeTempDir();
    const adapter = new LocalSqliteMemoryAdapter({
      databasePath: path.join(dir, 'memory.sqlite'),
    });

    try {
      await adapter.write({
        key: 'rb-1',
        metadata: { source: 'integration' },
        tenantId: 'tenant-a',
        text: 'runbook entry one',
        tier: 'episodic',
      });
      await adapter.write({
        key: 'rb-2',
        metadata: { source: 'integration' },
        tenantId: 'tenant-a',
        text: 'runbook entry two',
        tier: 'episodic',
      });

      const retrieved = await adapter.retrieve({ tenantId: 'tenant-a' });
      expect(retrieved).toHaveLength(2);

      await adapter.softDelete({ key: 'rb-1', tenantId: 'tenant-a', tier: 'episodic' });
      const afterSoftDelete = await adapter.retrieve({ tenantId: 'tenant-a' });
      expect(afterSoftDelete).toHaveLength(1);
      expect(afterSoftDelete[0]?.key).toBe('rb-2');

      await adapter.eraseTenantMemory({ tenantId: 'tenant-a' });
      const afterErase = await adapter.retrieve({ tenantId: 'tenant-a' });
      expect(afterErase).toHaveLength(0);
    } finally {
      adapter.close();
    }
  });
});
