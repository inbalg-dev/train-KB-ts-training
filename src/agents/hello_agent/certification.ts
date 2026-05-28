/**
 * Certification scenarios for `hello_agent`.
 *
 * The pod-wide certification orchestrator collects scenarios from each
 * registered agent. This file exposes one golden run that proves the
 * LangGraph compiles, both nodes execute, and the dispatcher surface
 * (`hello/say` → `hello/status`) round-trips.
 *
 * The golden run probes with a real name and tone and asserts that
 * the greeting mentions the supplied name.
 * @public
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { LocalObjectArtifactAdapter } from '@adapters/index.js';

import { HelloAgentService } from './application.js';
import type { HelloAgentRun } from './application.js';
import { AGENT_NAME, AGENT_VERSION } from './constants.js';

/**
 * Result emitted by {@link runHelloAgentCertification}.
 * @public
 */
export interface HelloAgentCertificationResult {
  readonly agentName: typeof AGENT_NAME;
  readonly agentVersion: typeof AGENT_VERSION;
  readonly run: HelloAgentRun;
  readonly statusMatchesRun: boolean;
  readonly nodeTraceComplete: boolean;
  readonly greetingMentionsName: boolean;
}

/**
 * Runs the golden scenario for `hello_agent`.
 * @param service - Optional pre-built service (used by tests). Defaults to a fresh in-memory service.
 * @returns Pass/fail bookkeeping for the certification harness.
 * @public
 */
export async function runHelloAgentCertification(
  service: HelloAgentService = new HelloAgentService({
    artifactStore: new LocalObjectArtifactAdapter({
      // eslint-disable-next-line n/no-sync -- synchronous tmpdir creation is acceptable in certification setup
      root: mkdtempSync(path.join(tmpdir(), 'hello-agent-cert-')),
    }),
  }),
): Promise<HelloAgentCertificationResult> {
  const run = await service.say({
    tenantId: 'tenant-cert',
    name: 'ITWorld',
    tone: 'enthusiastic',
  });
  const lookup = await service.status({ runId: run.runId });

  return {
    agentName: AGENT_NAME,
    agentVersion: AGENT_VERSION,
    run,
    statusMatchesRun: lookup.runId === run.runId && lookup.greeting === run.greeting,
    nodeTraceComplete: run.nodeTrace.length === 2 && run.nodeTrace[0] === 'plan' && run.nodeTrace[1] === 'respond',
    greetingMentionsName: run.greeting.includes('ITWorld'),
  };
}
