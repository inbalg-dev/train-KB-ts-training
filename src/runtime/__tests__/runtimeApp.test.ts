import { describe, expect, it } from 'vitest';

import { RuntimeEventBus, RuntimeOrchestrator, createRuntimeApp } from '../index.js';
import type { LangGraphAgentRunRequest, LangGraphAgentRunResult } from '@orchestration/index.js';

const tenantId = '00000000-0000-4000-8000-000000000001';

describe('P2-08 runtime app factory', () => {
  it('returns runtime readiness metadata from /health', async () => {
    const app = await createRuntimeApp({
      bundleHash: 'bundle-fixture',
      runtimeReady: false,
    });

    try {
      const response = await app.inject({ method: 'GET', url: '/health' });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        bundleHash: 'bundle-fixture',
        runtime_ready: false,
        status: 'ok',
      });
    } finally {
      await app.close();
    }
  });

  it('serves minimal public and full authenticated agent cards', async () => {
    const app = await createRuntimeApp({
      agentCard: {
        authentication: { type: 'bearer' },
        capabilities: ['tasks', 'rca-codefix'],
        contracts: ['tasks/create'],
        skills: [{ id: 'rca-codefix', name: 'RCA Codefix' }],
      },
      bundleHash: 'bundle-fixture',
      runtimeReady: false,
    });

    try {
      const publicResponse = await app.inject({ method: 'GET', url: '/.well-known/agent.json' });
      const authenticatedResponse = await app.inject({
        headers: { authorization: 'Bearer token' },
        method: 'GET',
        url: '/.well-known/agent.json',
      });

      expect(publicResponse.statusCode).toBe(200);
      expect(publicResponse.json()).toEqual({
        capabilities: ['tasks', 'rca-codefix'],
        name: 'va-op-alpha-ts',
        version: '0.0.0',
      });
      expect(authenticatedResponse.statusCode).toBe(200);
      expect(authenticatedResponse.json()).toMatchObject({
        contracts: ['tasks/create'],
        skills: [{ id: 'rca-codefix', name: 'RCA Codefix' }],
      });
    } finally {
      await app.close();
    }
  });

  it('surfaces per-agent contractsRef on the authenticated agent card but hides it from the public view', async () => {
    const contractsRef = [
      Object.freeze({
        agentName: 'hello_agent',
        bundleSha256: 'a'.repeat(64),
        files: Object.freeze([
          Object.freeze({ relativePath: 'SOUL.md', contentSha256: 'b'.repeat(64) }),
          Object.freeze({ relativePath: 'SKILLS.md', contentSha256: 'c'.repeat(64) }),
        ]),
      }),
    ];

    const app = await createRuntimeApp({
      agentCard: {
        authentication: { type: 'bearer' },
        capabilities: ['tasks', 'hello-greet'],
        contracts: ['tasks/create'],
        contractsRef,
        skills: [{ id: 'hello-greet', name: 'Hello Greeter' }],
      },
      bundleHash: 'bundle-fixture',
      runtimeReady: true,
    });

    try {
      const publicResponse = await app.inject({ method: 'GET', url: '/.well-known/agent.json' });
      const authenticatedResponse = await app.inject({
        headers: { authorization: 'Bearer token' },
        method: 'GET',
        url: '/.well-known/agent.json',
      });

      expect(publicResponse.statusCode).toBe(200);
      expect(publicResponse.json()).not.toHaveProperty('contractsRef');

      expect(authenticatedResponse.statusCode).toBe(200);
      expect(authenticatedResponse.json()).toMatchObject({
        contractsRef: [
          {
            agentName: 'hello_agent',
            bundleSha256: 'a'.repeat(64),
            files: [
              { relativePath: 'SOUL.md', contentSha256: 'b'.repeat(64) },
              { relativePath: 'SKILLS.md', contentSha256: 'c'.repeat(64) },
            ],
          },
        ],
      });
    } finally {
      await app.close();
    }
  });

  it('applies security headers, CORS allow-listing, and body limits', async () => {
    const app = await createRuntimeApp({
      bodyLimitBytes: 16,
      bundleHash: 'bundle-fixture',
      corsAllowedOrigins: ['https://trusted.example'],
      runtimeReady: false,
    });

    try {
      const health = await app.inject({ method: 'GET', url: '/health' });
      const preflight = await app.inject({
        headers: {
          'access-control-request-method': 'GET',
          origin: 'https://evil.example',
        },
        method: 'OPTIONS',
        url: '/health',
      });
      const oversized = await app.inject({
        headers: { 'content-type': 'application/json' },
        method: 'POST',
        payload: JSON.stringify({ value: 'this payload is too large' }),
        url: '/jsonrpc',
      });

      expect(health.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(health.headers['content-security-policy']).toContain("default-src 'self'");
      expect(preflight.statusCode).toBe(403);
      expect(oversized.statusCode).toBe(413);
    } finally {
      await app.close();
    }
  });

  it('orchestrates a LangGraph workflow by default and emits runtime events', async () => {
    const events = new RuntimeEventBus();
    const orchestrator = new RuntimeOrchestrator({ events });

    const result = await orchestrator.run({
      input: 'diagnose failed unit test',
      tenantId,
    });

    expect(result).toMatchObject({
      completionReason: 'completed',
      finalResponse: 'deterministic response',
      routeKind: 'langgraph_workflow',
      tenantId,
    });
    expect(result.steps.map((step) => step.node)).toEqual(['prepare', 'reason', 'finalize']);
    expect(events.events).toHaveLength(2);
    expect(events.events.map((event) => event.type)).toEqual(['runtime.started', 'runtime.completed']);
    expect(events.events.at(-1)).toMatchObject({
      completionReason: 'completed',
      finalResponse: 'deterministic response',
    });
  });

  it('delegates to an injected workflow and preserves runtime events', async () => {
    const events = new RuntimeEventBus();
    const calls: LangGraphAgentRunRequest[] = [];
    const workflow = {
      run: (request: LangGraphAgentRunRequest): Promise<LangGraphAgentRunResult> => {
        calls.push(request);

        return Promise.resolve({
          completionReason: 'completed',
          finalResponse: 'stubbed workflow',
          routeKind: 'langgraph_workflow',
          steps: [{ node: 'finalize', summary: 'Stubbed workflow completed.' }],
          tenantId: request.tenantId,
        });
      },
    };
    const orchestrator = new RuntimeOrchestrator({ events, workflow });

    const result = await orchestrator.run({
      input: 'diagnose injected workflow',
      tenantId,
    });

    expect(calls).toEqual([
      {
        input: 'diagnose injected workflow',
        tenantId,
      },
    ]);
    expect(result).toMatchObject({
      completionReason: 'completed',
      finalResponse: 'stubbed workflow',
      tenantId,
    });
    expect(events.events.map((event) => event.type)).toEqual(['runtime.started', 'runtime.completed']);
  });
});
