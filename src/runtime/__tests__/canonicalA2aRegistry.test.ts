import { describe, expect, it } from 'vitest';

import { A2AErrorCode } from '@protocols/a2a.js';

import {
  A2A_METHOD_AUTHENTICATED_EXTENDED_CARD,
  A2A_METHOD_PUSH_NOTIFICATION_DELETE,
  A2A_METHOD_PUSH_NOTIFICATION_GET,
  A2A_METHOD_PUSH_NOTIFICATION_LIST,
  A2A_METHOD_PUSH_NOTIFICATION_SET,
  A2A_METHOD_TASKS_CANCEL,
  A2A_METHOD_TASKS_RESUBSCRIBE,
  A2AWireError,
  createCanonicalA2aRegistry,
} from '../canonicalA2aRegistry.js';
import type { TaskService } from '../taskService.js';

const PRINCIPAL = { id: 'caller', tenantId: 'tenant-a', roles: ['operator'] } as const;

function buildRegistry(overrides: Partial<TaskService> = {}) {
  return createCanonicalA2aRegistry({
    taskService: overrides as unknown as TaskService,
    agentCard: () => ({ name: 'demo', version: '0.1.0' }),
  });
}

describe('canonical A2A registry', () => {
  it('declares the seven canonical methods it owns', () => {
    const registry = buildRegistry();
    expect(registry.methods.has(A2A_METHOD_TASKS_CANCEL)).toBe(true);
    expect(registry.methods.has(A2A_METHOD_TASKS_RESUBSCRIBE)).toBe(true);
    expect(registry.methods.has(A2A_METHOD_PUSH_NOTIFICATION_SET)).toBe(true);
    expect(registry.methods.has(A2A_METHOD_PUSH_NOTIFICATION_GET)).toBe(true);
    expect(registry.methods.has(A2A_METHOD_PUSH_NOTIFICATION_LIST)).toBe(true);
    expect(registry.methods.has(A2A_METHOD_PUSH_NOTIFICATION_DELETE)).toBe(true);
    expect(registry.methods.has(A2A_METHOD_AUTHENTICATED_EXTENDED_CARD)).toBe(true);
  });

  it('returns the configured AgentCard for agent/getAuthenticatedExtendedCard', async () => {
    const registry = buildRegistry();
    const result = await registry.dispatch(
      {
        jsonrpc: '2.0',
        id: '1',
        method: A2A_METHOD_AUTHENTICATED_EXTENDED_CARD,
        params: {},
      },
      { principal: PRINCIPAL },
    );
    expect(result).toEqual({ name: 'demo', version: '0.1.0' });
  });

  it('reports AuthenticatedExtendedCardNotConfigured when no card is provided', async () => {
    const registry = createCanonicalA2aRegistry({ taskService: {} as TaskService });
    await expect(
      registry.dispatch(
        {
          jsonrpc: '2.0',
          id: '1',
          method: A2A_METHOD_AUTHENTICATED_EXTENDED_CARD,
          params: {},
        },
        { principal: PRINCIPAL },
      ),
    ).rejects.toMatchObject({ code: A2AErrorCode.AuthenticatedExtendedCardNotConfigured });
  });

  it('returns UnsupportedOperation for tasks/resubscribe until streaming lands', async () => {
    const registry = buildRegistry();
    await expect(
      registry.dispatch(
        {
          jsonrpc: '2.0',
          id: '1',
          method: A2A_METHOD_TASKS_RESUBSCRIBE,
          params: { id: 'task-1' },
        },
        { principal: PRINCIPAL },
      ),
    ).rejects.toMatchObject({ code: A2AErrorCode.UnsupportedOperation });
  });

  it('CRUDs push-notification config end-to-end', async () => {
    const registry = buildRegistry();
    const setResult = (await registry.dispatch(
      {
        jsonrpc: '2.0',
        id: '1',
        method: A2A_METHOD_PUSH_NOTIFICATION_SET,
        params: {
          taskId: 'task-1',
          config: { url: 'https://example.com/cb', token: 't' },
        },
      },
      { principal: PRINCIPAL },
    )) as { taskId: string; config: { id: string; url: string } };
    expect(setResult.taskId).toBe('task-1');
    expect(setResult.config.id).toMatch(/^cfg-/u);

    const listResult = (await registry.dispatch(
      {
        jsonrpc: '2.0',
        id: '2',
        method: A2A_METHOD_PUSH_NOTIFICATION_LIST,
        params: { taskId: 'task-1' },
      },
      { principal: PRINCIPAL },
    )) as { configs: readonly { id: string }[] };
    expect(listResult.configs).toHaveLength(1);

    const deleteResult = (await registry.dispatch(
      {
        jsonrpc: '2.0',
        id: '3',
        method: A2A_METHOD_PUSH_NOTIFICATION_DELETE,
        params: { taskId: 'task-1', configId: setResult.config.id },
      },
      { principal: PRINCIPAL },
    )) as { deleted: boolean };
    expect(deleteResult.deleted).toBe(true);

    await expect(
      registry.dispatch(
        {
          jsonrpc: '2.0',
          id: '4',
          method: A2A_METHOD_PUSH_NOTIFICATION_GET,
          params: { taskId: 'task-1' },
        },
        { principal: PRINCIPAL },
      ),
    ).rejects.toMatchObject({ code: A2AErrorCode.PushNotificationNotSupported });
  });

  it('emits UnsupportedOperation for tasks/cancel without a TaskService.cancel hook', async () => {
    const registry = buildRegistry();
    await expect(
      registry.dispatch(
        {
          jsonrpc: '2.0',
          id: '1',
          method: A2A_METHOD_TASKS_CANCEL,
          params: { id: 'task-1' },
        },
        { principal: PRINCIPAL },
      ),
    ).rejects.toBeInstanceOf(A2AWireError);
  });
});
