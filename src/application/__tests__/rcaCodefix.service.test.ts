import { describe, expect, it } from 'vitest';

import { InMemoryRcaCodefixRepository, RcaCodefixService } from '../index.js';

describe('P2-05 RcaCodefixService', () => {
  it('runs start → status → artifacts → approve_pr for a seeded scenario', async () => {
    const repository = new InMemoryRcaCodefixRepository();
    const service = new RcaCodefixService({
      repository,
      seededPatch: 'diff --git a/src/example.ts b/src/example.ts',
    });

    const started = await service.start({
      problem: 'test failure in example.ts',
      runId: 'run-1',
      tenantId: 'tenant-a',
    });

    expect(started.state).toBe('patch_ready');

    await expect(service.status({ workflowId: started.workflowId, tenantId: 'tenant-a' })).resolves.toMatchObject({
      state: 'patch_ready',
      workflowId: started.workflowId,
    });

    await expect(service.artifacts({ workflowId: started.workflowId, tenantId: 'tenant-a' })).resolves.toEqual([
      {
        artifactId: `${started.workflowId}:patch`,
        content: 'diff --git a/src/example.ts b/src/example.ts',
        type: 'patch',
      },
    ]);

    await expect(
      service.approvePr({
        approverId: 'principal-1',
        workflowId: started.workflowId,
        tenantId: 'tenant-a',
      }),
    ).resolves.toMatchObject({
      approvedBy: 'principal-1',
      state: 'approved',
      workflowId: started.workflowId,
    });
  });
});
