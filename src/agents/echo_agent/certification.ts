/**
 * Certification scenarios for `echo_agent`.
 *
 * The pod-wide certification orchestrator collects scenarios from each
 * registered agent. This file exposes one golden run that proves the
 * LangGraph compiles, both nodes execute, every transform mode works,
 * and the dispatcher surface (`echo/transform` → `echo/status`)
 * round-trips.
 * @public
 */
import { EchoAgentService, applyTransform } from './application.js';
import type { EchoAgentRun } from './application.js';
import { AGENT_NAME, AGENT_VERSION } from './constants.js';

/**
 * Result emitted by {@link runEchoAgentCertification}.
 * @public
 */
export interface EchoAgentCertificationResult {
  readonly agentName: typeof AGENT_NAME;
  readonly agentVersion: typeof AGENT_VERSION;
  readonly run: EchoAgentRun;
  readonly statusMatchesRun: boolean;
  readonly nodeTraceComplete: boolean;
  readonly upperProducesUpper: boolean;
  readonly reverseRoundTrips: boolean;
  readonly shoutEndsWithExclamation: boolean;
}

/**
 * Runs the golden scenario for `echo_agent`.
 * @param service - Optional pre-built service (used by tests).
 * @returns Pass/fail bookkeeping for the certification harness.
 * @public
 */
export async function runEchoAgentCertification(
  service: EchoAgentService = new EchoAgentService(),
): Promise<EchoAgentCertificationResult> {
  const run = await service.transform({
    tenantId: 'tenant-cert',
    text: 'Hello, ITWorld!',
    mode: 'shout',
  });
  const lookup = await service.status({ runId: run.runId });

  const reversedTwice = applyTransform(applyTransform('palindrome-tester', 'reverse'), 'reverse');

  return {
    agentName: AGENT_NAME,
    agentVersion: AGENT_VERSION,
    run,
    statusMatchesRun: lookup.runId === run.runId && lookup.output === run.output,
    nodeTraceComplete: run.nodeTrace.length === 2 && run.nodeTrace[0] === 'receive' && run.nodeTrace[1] === 'transform',
    upperProducesUpper: applyTransform('mixed Case 42', 'upper') === 'MIXED CASE 42',
    reverseRoundTrips: reversedTwice === 'palindrome-tester',
    shoutEndsWithExclamation: run.output.endsWith('!'),
  };
}
