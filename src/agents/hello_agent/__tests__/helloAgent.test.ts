/**
 * Unit tests for the `hello_agent` LangGraph + service + pod-integration surface.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { LocalObjectArtifactAdapter, RegexPiiRedactor } from '@adapters/index.js';

import {
  HelloAgentService,
  HelloSayRequestSchema,
  HelloStatusRequestSchema,
  buildHelloAgentGraph,
} from '../application.js';
import { A2A_METHOD_NAMESPACE, A2A_METHOD_SAY, A2A_METHOD_STATUS, AGENT_NAME } from '../constants.js';
import { runHelloAgentCertification } from '../certification.js';

function freshArtifactStore(): LocalObjectArtifactAdapter {
  // eslint-disable-next-line n/no-sync -- synchronous tmpdir creation is acceptable in test setup
  const root = mkdtempSync(path.join(tmpdir(), 'hello-agent-test-'));
  return new LocalObjectArtifactAdapter({ root });
}

describe('HelloAgent constants', () => {
  it('declares the canonical A2A namespace', () => {
    expect(A2A_METHOD_NAMESPACE.has(A2A_METHOD_SAY)).toBe(true);
    expect(A2A_METHOD_NAMESPACE.has(A2A_METHOD_STATUS)).toBe(true);
    expect(A2A_METHOD_NAMESPACE.size).toBe(2);
  });
});

describe('HelloAgent LangGraph', () => {
  it('compiles and executes plan → respond deterministically', async () => {
    const graph = buildHelloAgentGraph();
    const result = await graph.invoke({ name: 'IT World', tone: 'friendly' });
    expect(result.greeting).toBe('Hello, IT World!');
    expect(result.trace).toEqual(['plan', 'respond']);
  });
});

describe('HelloAgentService', () => {
  it('produces a deterministic run for hello/say and looks it up via hello/status', async () => {
    let counter = 0;
    const service = new HelloAgentService({
      idGenerator: () => `hello-${++counter}`,
      clock: () => new Date('2026-01-01T00:00:00.000Z'),
      artifactStore: freshArtifactStore(),
    });
    const say = HelloSayRequestSchema.parse({ name: 'Ada', tone: 'formal' });
    const run = await service.say(say);
    expect(run.runId).toBe('hello-1');
    expect(run.agentName).toBe(AGENT_NAME);
    expect(run.greeting).toBe('Good day, Ada.');
    expect(run.nodeTrace).toEqual(['plan', 'respond']);
    expect(run.redacted).toBe(false);
    const status = HelloStatusRequestSchema.parse({ runId: run.runId });
    const fetched = await service.status(status);
    expect(fetched).toEqual(run);
  });

  it('rejects status lookups for unknown runs', async () => {
    const service = new HelloAgentService({ artifactStore: freshArtifactStore() });
    await expect(service.status({ runId: 'missing' })).rejects.toThrow(/hello_agent run not found/);
  });
});

describe('HelloAgentService pod integrations', () => {
  it('redacts PII in the inbound name through @ports/PiiRedactorPort', async () => {
    let counter = 0;
    const service = new HelloAgentService({
      idGenerator: () => `hello-${++counter}`,
      piiRedactor: new RegexPiiRedactor(),
      artifactStore: freshArtifactStore(),
    });
    const run = await service.say({
      tenantId: 'tenant-a',
      name: 'IT World <itworld@example.com>',
      tone: 'friendly',
    });
    expect(run.redacted).toBe(true);
    expect(run.greeting).not.toContain('itworld@example.com');
    expect(run.greeting).toContain('REDACTED_EMAIL');
  });

  it('persists each greeting as a scanned artifact via @artifacts + @adapters', async () => {
    let counter = 0;
    const service = new HelloAgentService({
      idGenerator: () => `hello-${++counter}`,
      artifactStore: freshArtifactStore(),
    });
    const run = await service.say({
      tenantId: 'tenant-a',
      name: 'IT World',
      tone: 'enthusiastic',
    });
    expect(run.artifact.scannerStatus).toBe('pass');
    expect(run.artifact.contentType).toBe('text/markdown');
    expect(run.artifact.uri.startsWith('file://')).toBe(true);
    expect(run.artifact.sha256).toMatch(/^[\da-f]{64}$/u);
    expect(run.artifact.sizeBytes).toBeGreaterThan(0);
    expect(run.artifact.artifactId).toBe(`${run.runId}.md`);
  });
});

describe('hello_agent certification', () => {
  it('runs the golden scenario end to end', async () => {
    const result = await runHelloAgentCertification();
    expect(result.nodeTraceComplete).toBe(true);
    expect(result.statusMatchesRun).toBe(true);
    expect(result.greetingMentionsName).toBe(true);
  });
});
