/**
 * Public package entry for va-op-alpha-ts.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §11.5 + §6.11. The
 * SDK barrel re-exports only the published surface from `@sdk/*`. Layer
 * barrels (`@domain/*`, `@ports/*`, `@configs/*`, `@schemas/*`,
 * `@application/*`) are re-exported here purely so other layers (and
 * dependency-cruiser's `no-orphans` rule) treat them as connected.
 *
 * The SDK consumer surface lands in P5 — until then, importing from
 * `va-op-alpha-ts` will give you the layer barrels but no stable contract.
 */
export * from './adapters/index.js';
export * from './agents/index.js';
export * from './application/index.js';
export * from './artifacts/index.js';
export * from './certification/index.js';
export * from './configs/index.js';
export * from './controllers/index.js';
export * from './evaluation/index.js';
export * from './manners/index.js';
export * from './memory/index.js';
export * from './operations/index.js';
export * from './orchestration/index.js';
export * from './policy/index.js';
export * from './ports/index.js';
export * from './protocols/index.js';
export * from './runtime/index.js';
export * from './sdk/index.js';
export * from './selfImprovement/index.js';
export * from './utils/index.js';

// `domain/` re-exports a legacy `DurableTaskState` type that
// pre-dates the spec-faithful runtime FSM. Re-export it under a
// disambiguated name so consumers of the package barrel can pick the
// right one. Layer-internal callers should keep importing from
// `@domain/task` directly.
export type { ArtifactId, Branded, PrincipalId, RunId, TaskId, TenantId, ToolId } from './domain/index.js';
export type { DurableTaskState as DomainDurableTaskState, Task, TaskAuditAction } from './domain/index.js';
export {
  ArtifactIdSchema,
  DurableTaskStates as DomainDurableTaskStates,
  PrincipalIdSchema,
  RunIdSchema,
  TASK_AUDIT_ACTIONS,
  TASK_TRANSITION_TABLE,
  TaskDomainError,
  TaskIdSchema,
  TaskInvalidTransitionError,
  TaskVersionMismatchError,
  TenantIdSchema,
  ToolIdSchema,
  canTransition as canDomainTaskTransition,
  transition as runDomainTaskTransition,
} from './domain/index.js';

// Re-export `@schemas` last so its wire-shape models are visible at
// the top-level package barrel. The schemas tree owns the canonical
// A2A `Task` / `Message` / `Artifact` wire shapes (mirroring
// `va_op_alpha.schemas.a2a_models`) — these intentionally collide
// with the in-process domain `Task` and the controller's
// `A2A{Task,Message,Artifact}` shapes. We resolve the collisions by
// re-exporting the wire names with an `A2A` prefix at the package
// boundary while keeping the unprefixed names available via
// `@schemas/a2aModels` for layer-internal callers.
export {
  A2AErrorEnvelopeSchema,
  AgentCardCapabilitiesSchema,
  AgentCardExtensionSchema,
  AgentCardProviderSchema,
  AgentCardSchema,
  AgentCardSkillSchema,
  ArtifactSchema as A2AArtifactSchema,
  DataPartSchema,
  EXT_GUARDRAIL_EVENT_V1,
  EXT_HITL_V1,
  EXT_HOTL_OBSERVABILITY_V1,
  FilePartSchema,
  FileWithBytesSchema,
  FileWithUriSchema,
  GUARDRAIL_DATAPART_MIME_TYPE,
  InsufficientCredentialsDetailSchema,
  JSONRPC_ERROR_CODES,
  JsonRpcErrorEnvelopeSchema,
  JsonRpcErrorResponseSchema,
  JsonRpcIdSchema,
  JsonRpcRequestSchema,
  JsonRpcResponseSchema,
  JsonRpcSuccessResponseSchema,
  MessageRoleSchema,
  MessageSchema as A2AMessageSchema,
  MessageValidationDetailSchema,
  PartSchema,
  PushNotificationAuthInfoSchema,
  PushNotificationConfigSchema,
  StreamEventSchema,
  StreamMessageEventSchema,
  TaskArtifactUpdateEventSchema,
  TaskSchema as A2ATaskSchema,
  TaskStatusSchema,
  TaskStatusUpdateEventSchema,
  TextPartSchema,
  TimeoutDetailSchema,
} from './schemas/index.js';

export type {
  A2AErrorEnvelope,
  AgentCard,
  AgentCardCapabilities,
  AgentCardExtension,
  AgentCardProvider,
  AgentCardSkill,
  Artifact as A2AWireArtifact,
  DataPart,
  FilePart,
  FileWithBytes,
  FileWithUri,
  InsufficientCredentialsDetail,
  JsonRpcErrorCode,
  JsonRpcErrorEnvelope,
  JsonRpcErrorResponse,
  JsonRpcRequest,
  JsonRpcResponse,
  JsonRpcSuccessResponse,
  Message as A2AWireMessage,
  MessageRole,
  MessageValidationDetail,
  Part,
  PushNotificationAuthInfo,
  PushNotificationConfig,
  StreamEvent,
  StreamMessageEvent,
  Task as A2AWireTask,
  TaskArtifactUpdateEvent,
  TaskStatus,
  TaskStatusUpdateEvent,
  TextPart,
  TimeoutDetail,
} from './schemas/index.js';
