/**
 * Certification scenarios for the `_template` agent.
 *
 * The pod-wide certification orchestrator collects scenarios from each
 * registered agent. This file exposes one golden run that proves the
 * LangGraph compiles, both nodes execute, and the dispatcher surface
 * (`_template/start` → `_template/status`) round-trips.
 *
 * Replace the inputs and assertions with real scenarios that exercise
 * the agent's contracts (`contracts/EVALUATION.md`).
 * @public
 */
import { TemplateAgentService } from './application.js';
import type { TemplateAgentRun } from './application.js';
import { AGENT_NAME, AGENT_VERSION } from './constants.js';

/**
 * Result emitted by {@link runTemplateAgentCertification}.
 * @public
 */
export interface TemplateAgentCertificationResult {
  readonly agentName: typeof AGENT_NAME;
  readonly agentVersion: typeof AGENT_VERSION;
  readonly run: TemplateAgentRun;
  readonly statusMatchesRun: boolean;
  readonly nodeTraceComplete: boolean;
}

/**
 * Runs the golden scenario for the `_template` agent.
 * @param service - Optional pre-built service (used by tests). Defaults
 *   to a fresh in-memory service.
 * @returns Pass/fail bookkeeping for the certification harness.
 * @public
 */
export async function runTemplateAgentCertification(
  service: TemplateAgentService = new TemplateAgentService(),
): Promise<TemplateAgentCertificationResult> {
  const run = await service.start({
    tenantId: 'tenant-cert',
    input: 'certification-input',
  });
  const lookup = await service.status({ runId: run.runId });

  return {
    agentName: AGENT_NAME,
    agentVersion: AGENT_VERSION,
    run,
    statusMatchesRun: lookup.runId === run.runId && lookup.output === run.output,
    nodeTraceComplete: run.nodeTrace.length === 2 && run.nodeTrace[0] === 'plan' && run.nodeTrace[1] === 'respond',
  };
}
