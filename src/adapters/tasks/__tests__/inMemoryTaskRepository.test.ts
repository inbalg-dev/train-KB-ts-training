/**
 * Unit tests for the in-memory `TaskRepository` adapter.
 */
import { describe, expect, it } from 'vitest';

import { TaskInvalidTransitionError, TaskVersionMismatchError } from '@domain/index.js';
import type { Task, TaskId, TenantId } from '@domain/index.js';

import { InMemoryTaskRepository } from '../inMemoryTaskRepository.js';

function makeTask(overrides: Partial<Task> = {}): Task {
  const base: Task = {
    taskId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa' as TaskId,
    tenantId: '11111111-1111-4111-1111-111111111111' as TenantId,
    principalId: '22222222-2222-4222-2222-222222222222' as Task['principalId'],
    state: 'created',
    title: 'demo task',
    version: 1,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  };
  return { ...base, ...overrides };
}

describe('InMemoryTaskRepository', () => {
  it('saves and looks up a task within a tenant scope', async () => {
    const repo = new InMemoryTaskRepository();
    const task = makeTask();
    await repo.save(task);
    await expect(repo.findById(task.tenantId, task.taskId)).resolves.toEqual(task);
  });

  it('hides tasks from foreign tenants', async () => {
    const repo = new InMemoryTaskRepository();
    const task = makeTask();
    await repo.save(task);
    const otherTenant = '33333333-3333-4333-3333-333333333333' as TenantId;
    await expect(repo.findById(otherTenant, task.taskId)).resolves.toBeUndefined();
  });

  it('rejects duplicate saves', async () => {
    const repo = new InMemoryTaskRepository();
    const task = makeTask();
    await repo.save(task);
    await expect(async () => repo.save(task)).rejects.toThrow(/already exists/u);
  });

  it('transitions, bumps version, and stamps updatedAt', async () => {
    let now = new Date('2025-01-02T00:00:00.000Z');
    const repo = new InMemoryTaskRepository({ clock: () => now });
    const task = makeTask();
    await repo.save(task);

    now = new Date('2025-01-03T00:00:00.000Z');
    const planned = await repo.transition(task.taskId, 1, 'planned');
    expect(planned.state).toBe('planned');
    expect(planned.version).toBe(2);
    expect(planned.updatedAt).toBe('2025-01-03T00:00:00.000Z');
  });

  it('throws TaskVersionMismatchError when expectedVersion lags', async () => {
    const repo = new InMemoryTaskRepository();
    const task = makeTask();
    await repo.save(task);
    await repo.transition(task.taskId, 1, 'planned');
    await expect(async () => repo.transition(task.taskId, 1, 'in_progress')).rejects.toBeInstanceOf(
      TaskVersionMismatchError,
    );
  });

  it('rejects illegal FSM transitions via the pure domain function', async () => {
    const repo = new InMemoryTaskRepository();
    const task = makeTask();
    await repo.save(task);
    await expect(async () => repo.transition(task.taskId, 1, 'completed')).rejects.toBeInstanceOf(
      TaskInvalidTransitionError,
    );
  });

  it('lists tenant-scoped tasks newest first, honours state filter and limit', async () => {
    let now = new Date('2025-01-01T00:00:00.000Z');
    const repo = new InMemoryTaskRepository({ clock: () => now });
    const tenantA = '11111111-1111-4111-1111-111111111111' as TenantId;
    const tenantB = '99999999-9999-4999-9999-999999999999' as TenantId;
    const taskA1 = makeTask({
      taskId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaa1' as TaskId,
      tenantId: tenantA,
    });
    const taskA2 = makeTask({
      taskId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaa2' as TaskId,
      tenantId: tenantA,
    });
    const taskB = makeTask({
      taskId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb' as TaskId,
      tenantId: tenantB,
    });
    await repo.save(taskA1);
    await repo.save(taskA2);
    await repo.save(taskB);

    now = new Date('2025-01-04T00:00:00.000Z');
    await repo.transition(taskA1.taskId, 1, 'planned');
    now = new Date('2025-01-05T00:00:00.000Z');
    await repo.transition(taskA2.taskId, 1, 'planned');

    const listed = await repo.list({ tenantId: tenantA, state: 'planned', limit: 1 });
    expect(listed).toHaveLength(1);
    expect(listed[0]?.taskId).toBe(taskA2.taskId);

    const fullList = await repo.list({ tenantId: tenantA });
    expect(fullList.map((t) => t.taskId)).toEqual([taskA2.taskId, taskA1.taskId]);

    await expect(repo.list({ tenantId: tenantB })).resolves.toHaveLength(1);
  });
});
