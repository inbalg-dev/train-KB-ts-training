import { describe, expect, it } from 'vitest';

import { OrchestratorEntryPoint } from '@orchestration/index.js';
import { HelloAgentService, buildHelloAgentOrchestrationEntry } from '@/agents/index.js';
import type { ProtocolJsonRpcRequest } from '@protocols/index.js';

import { A2ATaskStore, createOrchestratorDispatch } from '../orchestratorDispatch.js';

function buildOrchestrator(): OrchestratorEntryPoint {
  return new OrchestratorEntryPoint({
    agents: [buildHelloAgentOrchestrationEntry({ service: new HelloAgentService() })],
  });
}

function messageSendRequest(text: string, overrides: Record<string, unknown> = {}): ProtocolJsonRpcRequest {
  return {
    jsonrpc: '2.0',
    id: 'rq-1',
    method: 'message/send',
    params: {
      message: { role: 'user', parts: [{ kind: 'text', text }] },
      ...overrides,
    },
  };
}

describe('orchestratorDispatch', () => {
  it('routes message/send without target_agent through the orchestrator', async () => {
    const orchestrator = buildOrchestrator();
    const taskStore = new A2ATaskStore();
    const dispatch = createOrchestratorDispatch({ orchestrator, taskStore });

    const result = await dispatch(messageSendRequest('greet Ada'));

    expect(result.handled).toBe(true);
    if (!result.handled) return;

    expect(result.result.id).toMatch(/^a2a-task-/);
    expect(result.result.status.state).toBe('completed');
    expect(result.result.history).toHaveLength(2);
    expect(result.result.history[0]!.role).toBe('user');
    expect(result.result.history[1]!.role).toBe('agent');
    expect(result.result.artifacts).toHaveLength(1);
    expect(result.result.metadata['profile']).toBe('orchestrated');
    expect(taskStore.size).toBe(1);
  });

  it('returns handled=false when target_agent is set', async () => {
    const orchestrator = buildOrchestrator();
    const dispatch = createOrchestratorDispatch({ orchestrator });

    const result = await dispatch(messageSendRequest('greet Ada', { target_agent: 'hello_agent' }));

    expect(result.handled).toBe(false);
  });

  it('returns handled=false for non-message methods', async () => {
    const orchestrator = buildOrchestrator();
    const dispatch = createOrchestratorDispatch({ orchestrator });

    const result = await dispatch({
      jsonrpc: '2.0',
      id: 'rq-1',
      method: 'hello/say',
      params: { tenantId: 'tenant-a', name: 'Bob', tone: 'friendly' },
    });

    expect(result.handled).toBe(false);
  });

  it('handles message/stream the same as message/send', async () => {
    const orchestrator = buildOrchestrator();
    const dispatch = createOrchestratorDispatch({ orchestrator });

    const result = await dispatch({
      jsonrpc: '2.0',
      id: 'rq-2',
      method: 'message/stream',
      params: {
        message: { role: 'user', parts: [{ kind: 'text', text: 'hello world' }] },
      },
    });

    expect(result.handled).toBe(true);
    if (!result.handled) return;
    expect(result.result.status.state).toBe('completed');
  });

  it('uses session_id and tenant_id from params when provided', async () => {
    const orchestrator = buildOrchestrator();
    const dispatch = createOrchestratorDispatch({ orchestrator });

    const result = await dispatch(
      messageSendRequest('greet Ada', { session_id: 'custom-session', tenant_id: 'tenant-b' }),
    );

    expect(result.handled).toBe(true);
    if (!result.handled) return;
    expect(result.result.contextId).toBe('custom-session');
    expect(result.result.metadata['tenantId']).toBe('tenant-b');
  });
});
