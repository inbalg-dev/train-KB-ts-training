/**
 * A2A v0.3.x wire-shape Zod models.
 *
 * One file per top-level shape; this barrel re-exports the public
 * surface.
 *
 * Wire-format JSON Schema counterparts (used by external CI gates,
 * OpenAPI generators, downstream agents) live in the repo-root
 * `schemas/*.schema.json`. Keep the two aligned: when a Zod model
 * changes, update the matching JSON Schema (see
 * `.cursor/rules/20-a2a-schemas.mdc`).
 * @public
 */

export {
  AgentCardCapabilitiesSchema,
  AgentCardExtensionSchema,
  AgentCardProviderSchema,
  AgentCardSchema,
  AgentCardSkillSchema,
} from './agentCard.js';
export type {
  AgentCard,
  AgentCardCapabilities,
  AgentCardExtension,
  AgentCardProvider,
  AgentCardSkill,
} from './agentCard.js';

export { ArtifactSchema } from './artifact.js';
export type { Artifact } from './artifact.js';

export {
  A2AErrorEnvelopeSchema,
  InsufficientCredentialsDetailSchema,
  MessageValidationDetailSchema,
  TimeoutDetailSchema,
} from './errors.js';
export type {
  A2AErrorEnvelope,
  InsufficientCredentialsDetail,
  MessageValidationDetail,
  TimeoutDetail,
} from './errors.js';

export {
  EXT_GUARDRAIL_EVENT_V1,
  EXT_HITL_V1,
  EXT_HOTL_OBSERVABILITY_V1,
  GUARDRAIL_DATAPART_MIME_TYPE,
} from './extensions.js';

export {
  ACTOR,
  AGENT_ID,
  AGENT_VERSION,
  ARTIFACT_DIGEST,
  ARTIFACT_KIND,
  BAGGAGE,
  COST_USD,
  GUARDRAILS_CHECKED,
  GUARDRAIL_ID,
  GUARDRAIL_RECOMMENDED_ACTION,
  GUARDRAIL_SEVERITY,
  GUARDRAIL_VIOLATIONS,
  GUARDRAIL_VIOLATION_DATA,
  HITL_APPROVAL_RECEIPT_JWT,
  HITL_APPROVAL_TIMESTAMP,
  HITL_APPROVER_BINDING,
  HITL_APPROVER_ROLE,
  HITL_CRITICALITY_LEVEL,
  HITL_ESCALATION_RULES,
  HITL_EXPECTED_VERSION,
  HITL_FORM_SCHEMA,
  HITL_REQUIRES_SIGNATURE,
  HITL_SIGNATURE_VERIFICATION_URL,
  HITL_SIGNED_BY,
  HITL_TIMEOUT_SECONDS,
  LATENCY_MS,
  MODEL,
  RISK_REASON,
  RISK_SCORE,
  TENANT_ID,
  TOKENS_INPUT,
  TOKENS_OUTPUT,
  TOKEN_COUNT,
  TOOL_CALL_ID,
  TOOL_NAME,
  TRACEPARENT,
  TRACESTATE,
  TRACE_ID,
} from './metadataKeys.js';

export { MessageRoleSchema, MessageSchema } from './message.js';
export type { Message, MessageRole } from './message.js';

export {
  DataPartSchema,
  FilePartSchema,
  FileWithBytesSchema,
  FileWithUriSchema,
  PartSchema,
  TextPartSchema,
} from './parts.js';
export type { DataPart, FilePart, FileWithBytes, FileWithUri, Part, TextPart } from './parts.js';

export { PushNotificationAuthInfoSchema, PushNotificationConfigSchema } from './pushNotification.js';
export type { PushNotificationAuthInfo, PushNotificationConfig } from './pushNotification.js';

export {
  StreamEventSchema,
  StreamMessageEventSchema,
  TaskArtifactUpdateEventSchema,
  TaskStatusUpdateEventSchema,
} from './streaming.js';
export type { StreamEvent, StreamMessageEvent, TaskArtifactUpdateEvent, TaskStatusUpdateEvent } from './streaming.js';

export { TaskSchema, TaskStatusSchema } from './task.js';
export type { Task, TaskStatus } from './task.js';
