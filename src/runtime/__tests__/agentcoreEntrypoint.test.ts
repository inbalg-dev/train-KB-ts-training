import { describe, expect, it } from 'vitest';

import { OrchestratorEntryPoint } from '@orchestration/index.js';
import { HelloAgentService, buildHelloAgentOrchestrationEntry } from '@/agents/index.js';

import { createAgentCoreRuntimeFastify, invokeAgentCorePayload } from '../agentcoreEntrypoint.js';

describe('AgentCore Runtime entrypoint', () => {
  it('returns a Healthy ping with an iso8601 timestamp', async () => {
    const app = await createAgentCoreRuntimeFastify();
    try {
      const response = await app.inject({ method: 'GET', url: '/ping' });
      expect(response.statusCode).toBe(200);
      const payload: { status: string; time_of_last_update: string } = response.json();
      expect(payload.status).toBe('Healthy');
      expect(() => new Date(payload.time_of_last_update).toISOString()).not.toThrow();
    } finally {
      await app.close();
    }
  });

  it('routes a JSON-RPC envelope through the agent registry (hello/say)', async () => {
    const app = await createAgentCoreRuntimeFastify();
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/invocations',
        payload: {
          jsonrpc: '2.0',
          id: 'rq-1',
          method: 'hello/say',
          params: { tenantId: 'tenant-a', name: 'Alex', tone: 'friendly' },
        },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.id).toBe('rq-1');
      expect(body.result).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it('routes a flat invocation payload through InvocationService', async () => {
    const app = await createAgentCoreRuntimeFastify();
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/invocations',
        payload: {
          tenant_id: 'tenant-a',
          session_id: 'agentcore-session-1',
          prompt: 'check readiness',
          max_context_tokens: 7,
        },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.task_status).toBe('completed');
      expect(body.profile).toBe('aws_agentcore');
      expect(body.route).toBe('agentcore.smoke');
      expect(body.checkpoints).toEqual(['task_submitted', 'task_working', 'handler.invoked', 'task_completed']);
      expect(body.model_profile).toBe('local_default');
      const stringified = JSON.stringify(body);
      expect(stringified).not.toContain('input_required');
      expect(stringified).not.toContain('cancelled');
    } finally {
      await app.close();
    }
  });

  it('returns 404 for non-method-not-found routes (POST to / is rejected)', async () => {
    const app = await createAgentCoreRuntimeFastify();
    try {
      const response = await app.inject({ method: 'POST', url: '/' });
      expect(response.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});

describe('AgentCore orchestrator via message/send', () => {
  it('routes message/send through the orchestrator when no target_agent', async () => {
    const orchestrator = new OrchestratorEntryPoint({
      agents: [buildHelloAgentOrchestrationEntry({ service: new HelloAgentService() })],
    });
    const app = await createAgentCoreRuntimeFastify({ orchestrator });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/invocations',
        payload: {
          jsonrpc: '2.0',
          id: 'rq-orch-1',
          method: 'message/send',
          params: {
            message: { role: 'user', parts: [{ kind: 'text', text: 'greet Ada' }] },
          },
        },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.id).toBe('rq-orch-1');
      expect(body.result).toBeDefined();
      expect(body.result.id).toMatch(/^a2a-task-/);
      expect(body.result.status.state).toBe('completed');
      expect(body.result.metadata.profile).toBe('orchestrated');
    } finally {
      await app.close();
    }
  });

  it('falls through to agent dispatch when target_agent is set', async () => {
    const orchestrator = new OrchestratorEntryPoint({
      agents: [buildHelloAgentOrchestrationEntry({ service: new HelloAgentService() })],
    });
    const app = await createAgentCoreRuntimeFastify({ orchestrator });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/invocations',
        payload: {
          jsonrpc: '2.0',
          id: 'rq-orch-2',
          method: 'message/send',
          params: {
            target_agent: 'hello_agent',
            message: { role: 'user', parts: [{ kind: 'text', text: 'hi' }] },
          },
        },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.id).toBe('rq-orch-2');
      // Falls through to agentRegistry.dispatch which doesn't handle message/send
      // — so it should error with "Unhandled A2A method"
      expect(body.error).toBeDefined();
    } finally {
      await app.close();
    }
  });
});

describe('invokeAgentCorePayload (library form)', () => {
  it('routes JSON-RPC envelopes', async () => {
    const result = (await invokeAgentCorePayload({
      jsonrpc: '2.0',
      id: 'rq-1',
      method: 'hello/say',
      params: { tenantId: 'tenant-a', name: 'Robin', tone: 'friendly' },
    })) as { jsonrpc: string; result?: unknown };

    expect(result.jsonrpc).toBe('2.0');
    expect(result.result).toBeDefined();
  });

  it('routes flat payloads through InvocationService', async () => {
    const result = (await invokeAgentCorePayload({
      tenant_id: 'tenant-a',
      session_id: 'agentcore-session-2',
      prompt: 'hi',
    })) as unknown as Record<string, unknown>;

    expect(result['task_status']).toBe('completed');
    expect(result['profile']).toBe('aws_agentcore');
  });
});
