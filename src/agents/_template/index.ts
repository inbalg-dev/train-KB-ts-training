/**
 * Package barrel for the `_template` agent.
 *
 * Mirrors the canonical `hello_agent` / `echo_agent` `index.ts`
 * pattern: re-exports the agent's public surface (constants,
 * application service, certification, tools) so the pod-wide registry
 * can wire it without reaching into private modules.
 *
 * The `scripts/newAgent.ts` generator rewrites every `_template` /
 * `TemplateAgent` token in this file to the new agent's name when
 * copying the skeleton.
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
  A2A_METHOD_START,
  A2A_METHOD_STATUS,
  A2A_METHOD_NAMESPACE,
  DEFAULT_SCOPES,
  DEFAULT_MODEL_PROFILE,
  DEFAULT_TIMEOUT_SECONDS,
} from './constants.js';
export {
  TemplateAgentService,
  InMemoryTemplateAgentRunRepository,
  TemplateAgentStartRequestSchema,
  TemplateAgentStatusRequestSchema,
  buildTemplateAgentGraph,
} from './application.js';
export type {
  TemplateAgentRun,
  TemplateAgentRunRepository,
  TemplateAgentServiceOptions,
  TemplateAgentCompiledGraph,
  TemplateAgentGraphStateValues,
  TemplateAgentStartRequest,
  TemplateAgentStatusRequest,
} from './application.js';
export { runTemplateAgentCertification } from './certification.js';
export type { TemplateAgentCertificationResult } from './certification.js';
export { TEMPLATE_AGENT_TOOL_NAMES } from './tools/index.js';
