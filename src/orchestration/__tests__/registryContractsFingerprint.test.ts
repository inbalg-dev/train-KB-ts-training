/**
 * Unit tests — the orchestration registry surfaces real, on-disk
 * vertical-contract bundle fingerprints on the planner-facing summary
 * and the planner-context projection.
 *
 * The composition root (`src/server.ts`) loads each agent's markdown
 * contracts via `loadAgentContractBundle`, threads the resulting
 * `bundleSha256` (and per-file SHA256s) onto the agent's summary via
 * the per-agent `buildHelloAgentOrchestrationSummary` /
 * `buildEchoAgentOrchestrationSummary` builders, and only then calls
 * `OrchestrationAgentRegistry.register(...)`. The tests below exercise
 * exactly that flow against the real `src/agents/<name>/contracts/`
 * tree, so a missing field on the summary, a stale projection in
 * `toPlannerContext()`, or a regression in the loader is caught here.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { loadAgentContractBundle, toAgentContractsReference } from '@application/index.js';

import { buildEchoAgentOrchestrationSummary } from '@/agents/echo_agent/index.js';
import { buildHelloAgentOrchestrationSummary } from '@/agents/hello_agent/index.js';

import { OrchestrationAgentRegistry } from '../registry.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const agentsRoot = path.resolve(here, '..', '..', 'agents');
const helloAgentDirectory = path.join(agentsRoot, 'hello_agent');
const echoAgentDirectory = path.join(agentsRoot, 'echo_agent');

describe('OrchestrationAgentRegistry — contracts fingerprint on summaries', () => {
  it('carries the on-disk bundleSha256 + per-file SHA256s on hello_agent and echo_agent summaries', async () => {
    const helloBundle = await loadAgentContractBundle(helloAgentDirectory);
    const echoBundle = await loadAgentContractBundle(echoAgentDirectory);
    const helloReference = toAgentContractsReference('hello_agent', helloBundle);
    const echoReference = toAgentContractsReference('echo_agent', echoBundle);

    const registry = new OrchestrationAgentRegistry();
    registry.register({
      summary: buildHelloAgentOrchestrationSummary({
        bundleSha256: helloReference.bundleSha256,
        files: helloReference.files,
      }),
    });
    registry.register({
      summary: buildEchoAgentOrchestrationSummary({
        bundleSha256: echoReference.bundleSha256,
        files: echoReference.files,
      }),
    });

    const summaries = registry.getSummaries();
    const hello = summaries.find((entry) => entry.name === 'hello_agent');
    const echo = summaries.find((entry) => entry.name === 'echo_agent');

    expect(hello?.contractsBundleSha256).toBe(helloBundle.bundleSha256);
    expect(echo?.contractsBundleSha256).toBe(echoBundle.bundleSha256);
    expect(hello?.contractsBundleSha256).not.toBe(echo?.contractsBundleSha256);

    expect(hello?.contractsFiles?.length).toBe(helloReference.files.length);
    for (const file of hello?.contractsFiles ?? []) {
      expect(file.contentSha256).toMatch(/^[\da-f]{64}$/u);
      const match = helloReference.files.find((entry) => entry.relativePath === file.relativePath);
      expect(match?.contentSha256).toBe(file.contentSha256);
    }
  });

  it('projects contractsBundleSha256 through toPlannerContext for agents that have it', async () => {
    const helloBundle = await loadAgentContractBundle(helloAgentDirectory);
    const registry = new OrchestrationAgentRegistry();
    registry.register({
      summary: buildHelloAgentOrchestrationSummary({
        bundleSha256: helloBundle.bundleSha256,
      }),
    });

    const [planner] = registry.toPlannerContext();
    expect(planner?.contractsBundleSha256).toBe(helloBundle.bundleSha256);
  });

  it('omits contractsBundleSha256 from toPlannerContext when the summary has none', () => {
    const registry = new OrchestrationAgentRegistry();
    registry.register({
      summary: buildHelloAgentOrchestrationSummary(),
    });

    const [planner] = registry.toPlannerContext();
    expect(planner).toBeDefined();
    expect(planner).not.toHaveProperty('contractsBundleSha256');
  });
});
