/**
 * Unit tests — per-file Zod schemas + `parseConfigBundle` aggregate.
 *
 * Covers the happy-path shape of every required manifest file and a
 * representative failure mode per file so regressions are caught at
 * CI time rather than at deploy time.
 */
import { describe, expect, it } from 'vitest';

import {
  AgentCardManifestSchema,
  AuthManifestSchema,
  GuardrailsManifestSchema,
  MemoryManifestSchema,
  ManifestInvalidContentError,
  ObservabilityManifestSchema,
  RateLimitsManifestSchema,
  SandboxManifestSchema,
  TasksManifestSchema,
  ToolsManifestSchema,
  parseConfigBundle,
} from '../index.js';
import type { ConfigBundle } from '../index.js';

const validAgentCard = {
  agent: { id: 'va-op-alpha-ts', name: 'TS pod', version: '0.1.0' },
  authentication: { type: 'bearer' },
  skills: [],
};

const validAuth = {
  provider: 'bearer-hmac-jwt',
  issuer: 'urn:test:issuer',
  audience: 'urn:test:audience',
};

const validGuardrails = {
  chain: [
    { id: 'pii-redact', enabled: true },
    { id: 'rate-limit', enabled: false },
  ],
};

const validMemory = { tiers: { contextual: { enabled: true } } };

const validObservability = {
  otel: { enabled: false },
  logger: { level: 'info', redactPii: true },
};

const validRateLimits = { defaults: { capacity: 100, refillPerSecond: 10 }, buckets: [] };

const validSandbox = { defaultBackend: 'localDev', backends: { localDev: { enabled: true } } };

const validTasks = { defaults: { maxAttempts: 3, retryBackoffMs: 1000, ttlSec: 86_400 } };

const validTools = { tools: [] };

describe('per-file manifest schemas — happy path', () => {
  it('parses a valid agent-card.yaml', () => {
    expect(AgentCardManifestSchema.parse(validAgentCard).agent.name).toBe('TS pod');
  });

  it('parses a valid auth.yaml', () => {
    expect(AuthManifestSchema.parse(validAuth).issuer).toBe('urn:test:issuer');
  });

  it('parses a valid guardrails.yaml', () => {
    const parsed = GuardrailsManifestSchema.parse(validGuardrails);
    expect(parsed.chain.filter((entry) => entry.enabled).map((entry) => entry.id)).toEqual(['pii-redact']);
  });

  it('parses a valid memory.yaml', () => {
    expect(MemoryManifestSchema.parse(validMemory).tiers).toBeDefined();
  });

  it('parses a valid observability.yaml', () => {
    expect(ObservabilityManifestSchema.parse(validObservability).logger?.level).toBe('info');
  });

  it('parses a valid rate-limits.yaml', () => {
    expect(RateLimitsManifestSchema.parse(validRateLimits).defaults.capacity).toBe(100);
  });

  it('parses a valid sandbox.yaml', () => {
    expect(SandboxManifestSchema.parse(validSandbox).defaultBackend).toBe('localDev');
  });

  it('parses a valid tasks.yaml', () => {
    expect(TasksManifestSchema.parse(validTasks).defaults.maxAttempts).toBe(3);
  });

  it('parses a valid tools.yaml', () => {
    expect(ToolsManifestSchema.parse(validTools).tools).toEqual([]);
  });
});

describe('per-file manifest schemas — failure modes', () => {
  it('rejects an agent-card without agent.name', () => {
    expect(() => AgentCardManifestSchema.parse({ agent: { id: 'x', version: '0.0.0' } })).toThrow();
  });

  it('rejects an auth.yaml missing issuer', () => {
    expect(() => AuthManifestSchema.parse({ provider: 'noop', audience: 'a' })).toThrow();
  });

  it('rejects an observability.yaml with an unknown log level', () => {
    expect(() => ObservabilityManifestSchema.parse({ logger: { level: 'verbose' } })).toThrow();
  });

  it('rejects rate-limits with negative refill', () => {
    expect(() => RateLimitsManifestSchema.parse({ defaults: { capacity: 1, refillPerSecond: -1 } })).toThrow();
  });
});

function fakeBundle(overrides: Partial<Record<string, unknown>> = {}): ConfigBundle {
  const all: Record<string, unknown> = {
    'agent-card.yaml': validAgentCard,
    'auth.yaml': validAuth,
    'guardrails.yaml': validGuardrails,
    'memory.yaml': validMemory,
    'models.yaml': { providers: [], defaultProvider: 'mock' },
    'observability.yaml': validObservability,
    'rate-limits.yaml': validRateLimits,
    'sandbox.yaml': validSandbox,
    'tasks.yaml': validTasks,
    'tools.yaml': validTools,
    ...overrides,
  };
  return Object.freeze({
    bundleSha256: 'a'.repeat(64),
    files: Object.freeze(
      Object.entries(all).map(([relativePath, content]) =>
        Object.freeze({ relativePath, contentSha256: 'b'.repeat(64), content }),
      ),
    ),
  });
}

describe('parseConfigBundle (aggregate)', () => {
  it('returns a strongly-typed view for every required file (except models)', () => {
    const parsed = parseConfigBundle(fakeBundle());
    expect(parsed.agentCard.agent.name).toBe('TS pod');
    expect(parsed.auth.audience).toBe('urn:test:audience');
    expect(parsed.guardrails.chain).toHaveLength(2);
    expect(parsed.observability.logger?.level).toBe('info');
    expect(parsed.rateLimits.defaults.capacity).toBe(100);
    expect(parsed.sandbox.defaultBackend).toBe('localDev');
    expect(parsed.tasks.defaults.ttlSec).toBe(86_400);
    expect(parsed.tools.tools).toEqual([]);
    expect(parsed.memory.tiers).toBeDefined();
  });

  it('throws ManifestInvalidContentError when a file fails its schema', () => {
    const bundle = fakeBundle({ 'auth.yaml': { provider: 'noop' } });
    expect(() => parseConfigBundle(bundle)).toThrow(ManifestInvalidContentError);
  });

  it('throws ManifestInvalidContentError when a required file is missing from the bundle', () => {
    const bundle = fakeBundle();
    const trimmed: ConfigBundle = Object.freeze({
      bundleSha256: bundle.bundleSha256,
      files: Object.freeze(bundle.files.filter((entry) => entry.relativePath !== 'tasks.yaml')),
    });
    expect(() => parseConfigBundle(trimmed)).toThrow(ManifestInvalidContentError);
  });
});
