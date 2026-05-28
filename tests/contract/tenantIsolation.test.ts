import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { LocalObjectArtifactAdapter } from '@adapters/index.js';
import { LocalSqliteMemoryAdapter } from '@memory/index.js';
import { Action, authorize } from '@policy/index.js';
import { afterEach, describe, expect, it } from 'vitest';

const temporaryDirectories: string[] = [];

async function makeTemporaryDirectory(prefix: string): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), prefix));
  temporaryDirectories.push(directory);

  return directory;
}

describe('P2-14 tenant isolation contract', () => {
  afterEach(async () => {
    await Promise.all(
      temporaryDirectories.splice(0).map((directory) => rm(directory, { force: true, recursive: true })),
    );
  });

  it('isolates memory, artifacts, and policy decisions by the canonical tenant id', async () => {
    const memoryDirectory = await makeTemporaryDirectory('tenant-memory-');
    const artifactDirectory = await makeTemporaryDirectory('tenant-artifact-');
    const memory = new LocalSqliteMemoryAdapter({
      databasePath: path.join(memoryDirectory, 'memory.sqlite'),
    });
    const artifacts = new LocalObjectArtifactAdapter({ root: artifactDirectory });

    await memory.write({
      key: 'shared-key',
      metadata: {},
      tenantId: 'tenant-a',
      text: 'tenant-a-secret',
      tier: 'working',
    });
    await artifacts.write({
      artifactId: 'shared-artifact',
      content: Buffer.from('tenant-a-artifact'),
      contentType: 'text/plain',
      tenantId: 'tenant-a',
    });

    await expect(memory.read({ key: 'shared-key', tenantId: 'tenant-b', tier: 'working' })).resolves.toBeUndefined();
    await expect(artifacts.read({ artifactId: 'shared-artifact', tenantId: 'tenant-b' })).rejects.toThrow();
    expect(
      authorize({
        action: Action.TaskRead,
        principal: { id: 'principal-b', roles: ['operator'], tenantId: 'tenant-b' },
        resource: { id: 'shared-key', tenantId: 'tenant-a', type: 'task' },
      }),
    ).toMatchObject({ allowed: false, reason: 'tenant_mismatch' });
  });
});
