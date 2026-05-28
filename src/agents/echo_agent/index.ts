/**
 * Package barrel for `echo_agent`.
 *
 * Mirrors `hello_agent/index.ts` — re-exports the agent's public
 * surface (constants, application service, certification,
 * orchestration bridge) so the pod-wide registry can wire it without
 * reaching into private modules.
 *
 * Exposes the `echo/transform` and `echo/status` A2A methods and the
 * `echo-transform` AgentCard skill.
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
  A2A_METHOD_TRANSFORM,
  A2A_METHOD_STATUS,
  A2A_METHOD_NAMESPACE,
  DEFAULT_SCOPES,
  DEFAULT_TIMEOUT_SECONDS,
} from './constants.js';
export {
  EchoAgentService,
  InMemoryEchoAgentRunRepository,
  EchoTransformRequestSchema,
  EchoStatusRequestSchema,
  buildEchoAgentGraph,
  applyTransform,
} from './application.js';
export type {
  EchoAgentRun,
  EchoAgentRunRepository,
  EchoAgentServiceOptions,
  EchoTransformRequest,
  EchoStatusRequest,
  EchoMode,
} from './application.js';
export { runEchoAgentCertification } from './certification.js';
export type { EchoAgentCertificationResult } from './certification.js';
export {
  EchoAgentOrchestrationService,
  buildEchoAgentOrchestrationEntry,
  buildEchoAgentOrchestrationSummary,
  parseTransformRequest,
} from './orchestrationBridge.js';
export type {
  EchoAgentOrchestrationServiceOptions,
  EchoAgentOrchestrationSummaryContracts,
} from './orchestrationBridge.js';
export { ECHO_AGENT_TOOL_NAMES } from './tools/index.js';
