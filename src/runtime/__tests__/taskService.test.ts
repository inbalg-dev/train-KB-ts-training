/**
 * Unit tests for the durable-task TaskService.
 */
import { describe, expect, it } from 'vitest';

import { InMemoryTaskRepository } from '@adapters/index.js';

import { TaskService, type TaskExecutor } from '../taskService.js';

const TENANT = '11111111-1111-4111-1111-111111111111';
const PRINCIPAL = '22222222-2222-4222-2222-222222222222';

function buildService(executor: TaskExecutor): {
  service: TaskService;
  repository: InMemoryTaskRepository;
} {
  const repository = new InMemoryTaskRepository({
    clock: () => new Date('2025-01-01T00:00:00.000Z'),
  });
  let idCounter = 0;
  const service = new TaskService({
    repository,
    executor,
    clock: () => new Date('2025-01-01T00:00:00.000Z'),
    idGenerator: () => {
      idCounter += 1;
      return `aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaa${idCounter}`;
    },
    awaitExecutorInline: true,
  });
  return { service, repository };
}

describe('TaskService', () => {
  it('create() persists state=created and runs executor to completion', async () => {
    const { service } = buildService(() => Promise.resolve('hello world'));
    const record = await service.create({
      tenantId: TENANT,
      principalId: PRINCIPAL,
      title: 'demo',
      kind: 'orchestrator-invoke',
      params: { foo: 'bar' },
    });
    expect(record.state).toBe('created');
    expect(record.kind).toBe('orchestrator-invoke');

    const got = await service.get({ tenantId: TENANT, taskId: record.taskId });
    expect(got.task.state).toBe('completed');
    expect(got.result?.output).toBe('hello world');
    expect(got.result?.error).toBeUndefined();
  });

  it('transitions to failed when the executor throws', async () => {
    const { service } = buildService(() => Promise.reject(new Error('boom')));
    const record = await service.create({
      tenantId: TENANT,
      principalId: PRINCIPAL,
      title: 'demo',
      kind: 'orchestrator-invoke',
      params: {},
    });
    const got = await service.get({ tenantId: TENANT, taskId: record.taskId });
    expect(got.task.state).toBe('failed');
    expect(got.result?.error).toBe('boom');
    expect(got.result?.output).toBeUndefined();
  });

  it('rejects cross-tenant lookups', async () => {
    const { service } = buildService(() => Promise.resolve('ok'));
    const record = await service.create({
      tenantId: TENANT,
      principalId: PRINCIPAL,
      title: 'demo',
      kind: 'orchestrator-invoke',
      params: {},
    });
    await expect(
      service.get({
        tenantId: '99999999-9999-4999-9999-999999999999',
        taskId: record.taskId,
      }),
    ).rejects.toThrow(/Task not found/u);
  });

  it('executor receives the inbound context bundle', async () => {
    const seen: unknown[] = [];
    const { service } = buildService((ctx) => {
      seen.push(ctx);
      return Promise.resolve('ok');
    });
    await service.create({
      tenantId: TENANT,
      principalId: PRINCIPAL,
      title: 'capture',
      kind: 'orchestrator-invoke',
      params: { user: 'Ada' },
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      tenantId: TENANT,
      principalId: PRINCIPAL,
      title: 'capture',
      kind: 'orchestrator-invoke',
      params: { user: 'Ada' },
    });
  });
});
