import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CursorCliCodeAgentAdapter,
  DeterministicCodeAgentAdapter,
  LocalDevSandboxLifecycle,
  LocalObjectArtifactAdapter,
  TokenBucketRateLimiterAdapter,
} from '../index.js';

const tenantId = 'tenant-a';

describe('P2-01 adapters', () => {
  it('creates sandbox workspaces inside the jail and removes them on cleanup', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'va-op-sandbox-'));
    const sandbox = new LocalDevSandboxLifecycle({ root });

    try {
      const workspace = await sandbox.createWorkspace({
        runId: 'run-1',
        tenantId,
      });

      expect(workspace.path.startsWith(path.resolve(root))).toBe(true);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Workspace path is created by the adapter inside a temp jail.
      await readFile(path.join(workspace.path, '.sandbox.json'), 'utf8');

      await sandbox.cleanup(workspace);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Workspace path is created by the adapter inside a temp jail.
      await expect(readFile(workspace.path, 'utf8')).rejects.toMatchObject({
        code: 'ENOENT',
      });
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it('rejects sandbox escape segments and keeps adapters free of exec shell-outs', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'va-op-sandbox-'));
    const sandbox = new LocalDevSandboxLifecycle({ root });

    try {
      await expect(sandbox.createWorkspace({ runId: 'run-1', tenantId: '../escape' })).rejects.toThrow(/unsafe/u);
      await expect(sandbox.createWorkspace({ runId: '../../escape', tenantId })).rejects.toThrow(/unsafe/u);
      await expect(sandbox.createWorkspace({ runId: 'run/escape', tenantId })).rejects.toThrow(/unsafe/u);

      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test reads a fixed repository source path.
      const adapterSource = await readFile(path.join(process.cwd(), 'src/adapters/index.ts'), 'utf8');
      expect(adapterSource).not.toMatch(/child_process'\s*;\s*.*\bexec(?:File)?\b/su);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it('stores local artifacts with WORM semantics and tenant path isolation', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'va-op-artifacts-'));
    const artifacts = new LocalObjectArtifactAdapter({ root });

    try {
      const stored = await artifacts.write({
        artifactId: 'artifact-1',
        content: Buffer.from('hello'),
        contentType: 'text/plain',
        tenantId,
      });

      expect(stored.sizeBytes).toBe(5);
      await expect(artifacts.read({ artifactId: 'artifact-1', tenantId })).resolves.toEqual(Buffer.from('hello'));
      await expect(
        artifacts.write({
          artifactId: 'artifact-1',
          content: Buffer.from('changed'),
          contentType: 'text/plain',
          tenantId,
        }),
      ).rejects.toThrow(/already exists/u);
      await expect(
        artifacts.write({
          artifactId: '../escape',
          content: Buffer.from('bad'),
          contentType: 'text/plain',
          tenantId,
        }),
      ).rejects.toThrow(/unsafe/u);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it('returns deterministic code-agent runs that always require human approval', async () => {
    const adapter = new DeterministicCodeAgentAdapter({
      patch: 'diff --git a/file.ts b/file.ts',
    });

    const result = await adapter.run({
      instructions: 'fix it',
      runId: 'run-1',
      tenantId,
      workspacePath: '/tmp/workspace',
    });

    expect(result.requiresHumanApproval).toBe(true);
    expect(result.patch).toContain('diff --git');
    expect(result.summary).toContain('deterministic');
  });

  it('wraps Cursor CLI execution through an injectable runner', async () => {
    const adapter = new CursorCliCodeAgentAdapter({
      runner: (request) =>
        Promise.resolve({
          exitCode: 0,
          stderr: '',
          stdout: `ran:${request.instructions}`,
        }),
    });

    await expect(adapter.health()).resolves.toEqual({ ok: true });
    await expect(
      adapter.run({
        instructions: 'inspect workspace',
        runId: 'run-1',
        tenantId,
        workspacePath: '/tmp/workspace',
      }),
    ).resolves.toMatchObject({
      patch: 'ran:inspect workspace',
      requiresHumanApproval: true,
    });
  });

  it('throttles repeated tenant charges with a token bucket decision under 50ms', async () => {
    const limiter = new TokenBucketRateLimiterAdapter({
      capacity: 2,
      refillPerSecond: 0,
    });
    const started = performance.now();

    await expect(limiter.charge('tenant-a:tasks/create')).resolves.toMatchObject({
      allowed: true,
      remaining: 1,
    });
    await expect(limiter.charge('tenant-a:tasks/create')).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });
    await expect(limiter.charge('tenant-a:tasks/create')).resolves.toMatchObject({
      allowed: false,
      retryAfterMs: 1000,
    });
    expect(performance.now() - started).toBeLessThan(50);
  });
});
