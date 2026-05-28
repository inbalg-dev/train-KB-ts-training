/**
 * P3-17 — End-to-end round trip across all layers.
 *
 * Spawns the Fastify runtime in-process, hits `/health` and the public
 * `/.well-known/agent.json`, and confirms it serves shape-correct responses
 * before tearing down.
 */
import { createRuntimeApp } from '@runtime/index.js';
import { afterEach, describe, expect, it } from 'vitest';

let teardown: (() => Promise<void>) | undefined;

afterEach(async () => {
  if (teardown !== undefined) {
    await teardown();
    teardown = undefined;
  }
});

describe('P3-17 local all-layers e2e round-trip', () => {
  it('runtime serves health and minimal agent card without auth', async () => {
    const app = await createRuntimeApp({
      bundleHash: 'e2e-fixture',
      runtimeReady: true,
      agentCard: {
        authentication: { type: 'bearer' },
        capabilities: ['tasks'],
        contracts: ['tasks/create'],
        skills: [{ id: 'rca-codefix', name: 'RCA Codefix' }],
      },
    });
    teardown = async () => {
      await app.close();
    };

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ status: 'ok', bundleHash: 'e2e-fixture' });

    const card = await app.inject({ method: 'GET', url: '/.well-known/agent.json' });
    expect(card.statusCode).toBe(200);
    const body: { capabilities: string[]; name: string } = card.json();
    expect(body.capabilities).toContain('tasks');
    expect(body.name).toBe('va-op-alpha-ts');
  });
});
