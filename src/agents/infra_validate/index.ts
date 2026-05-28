/**
 * Package barrel for the `infra_validate` agent.
 *
 * Re-exports the agent's public surface (constants, application
 * service, certification, tools) so the pod-wide registry can wire
 * it without reaching into private modules.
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
  S3_ENDPOINT,
  S3_BUCKET,
  AUDIT_LOG_PREFIX,
  PG_HOST,
  PG_PORT,
  PG_DATABASE,
  PG_USER,
  PG_PASSWORD,
  SESSION_TABLE,
} from './constants.js';
export {
  InfraValidateAgentService,
  InMemoryInfraValidateRunRepository,
  InMemoryS3AuditStub,
  InMemoryPostgresSessionStub,
  InfraValidateStartRequestSchema,
  InfraValidateStatusRequestSchema,
  buildInfraValidateGraph,
} from './application.js';
export type {
  InfraValidateAgentRun,
  InfraValidateRunRepository,
  InfraValidateAgentServiceOptions,
  InfraValidateCompiledGraph,
  InfraValidateGraphStateValues,
  InfraValidateStartRequest,
  InfraValidateStatusRequest,
  InfraValidateStatusResult,
  S3AuditPort,
  PostgresSessionPort,
} from './application.js';
export { runInfraValidateCertification } from './certification.js';
export type { InfraValidateCertificationResult } from './certification.js';
export { INFRA_VALIDATE_AGENT_TOOL_NAMES, S3AuditTool, PostgresSessionTool } from './tools/index.js';
export type { S3AuditToolOptions, PostgresSessionToolOptions, SessionExecutionRecord } from './tools/index.js';
