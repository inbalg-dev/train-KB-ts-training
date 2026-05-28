/**
 * Package barrel for `hello_agent`.
 *
 * Mirrors the canonical Python `__init__.py` pattern: re-exports the
 * agent's public surface (constants, application service, certification)
 * so the pod-wide registry can wire it without reaching into private
 * modules.
 *
 * Exposes the `hello/say` A2A method, a `tone` request field, and a
 * `greeting` output field.
 *
 * Side effect at import time: registers `A2A_METHOD_NAMESPACE` with
 * the pod-wide A2A extension registry. Mirrors the Python convention
 * in `.cursor/rules/00-pod-architecture.mdc` ("Each agent's
 * `__init__.py` registers its A2A method namespace via
 * `register_extension`"). The registry is idempotent.
 * @public
 */
import { registerExtension } from '@protocols/a2a.js';

import { A2A_METHOD_NAMESPACE } from './constants.js';

registerExtension(A2A_METHOD_NAMESPACE);

export {
  AGENT_NAME,
  AGENT_VERSION,
  AGENT_SKILL,
  A2A_METHOD_SAY,
  A2A_METHOD_STATUS,
  A2A_METHOD_NAMESPACE,
  DEFAULT_SCOPES,
  DEFAULT_TIMEOUT_SECONDS,
  HELLO_SYSTEM_PROMPT,
} from './constants.js';
export {
  HelloAgentService,
  InMemoryHelloAgentRunRepository,
  HelloSayRequestSchema,
  HelloStatusRequestSchema,
  buildHelloAgentGraph,
} from './application.js';
export type {
  BuildHelloAgentGraphOptions,
  HelloAgentArtifactRecord,
  HelloAgentRun,
  HelloAgentRunRepository,
  HelloAgentServiceOptions,
  HelloSayRequest,
  HelloStatusRequest,
  HelloTone,
} from './application.js';
export { runHelloAgentCertification } from './certification.js';
export type { HelloAgentCertificationResult } from './certification.js';
export {
  HelloAgentOrchestrationService,
  buildHelloAgentOrchestrationEntry,
  buildHelloAgentOrchestrationSummary,
  parseSayRequest,
} from './orchestrationBridge.js';
export type {
  HelloAgentOrchestrationServiceOptions,
  HelloAgentOrchestrationSummaryContracts,
} from './orchestrationBridge.js';
export {
  A2AHelloAgentOrchestrationService,
  buildA2AHelloAgentOrchestrationEntry,
  toHelloAgentRun,
} from './a2aOrchestrationService.js';
export type { A2AHelloAgentOrchestrationServiceOptions, A2ATransport } from './a2aOrchestrationService.js';
export { HELLO_AGENT_TOOL_NAMES } from './tools/index.js';
