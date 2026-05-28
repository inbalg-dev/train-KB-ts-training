/**
 * Operations barrel.
 *
 * Pod-wide deployment / publication helpers that orchestrate AWS
 * Bedrock AgentCore resources. The helpers here are kept AWS-SDK-free
 * — the actual `aws bedrock-agentcore-control` calls live in
 * `scripts/ops/publishAgentcoreRegistry.ts` so this module stays
 * trivially unit-testable.
 * @public
 */
export {
  A2A_PROTOCOL_VERSION,
  A2A_REGISTRY_SCHEMA_VERSION,
  DEFAULT_AGENTCORE_TARGET,
  DEFAULT_DEPLOYED_STATE_PATH,
  DEFAULT_RECORD_NAME,
  DEFAULT_REGISTRY_NAME,
  LOCAL_HOSTNAMES,
  POD_PLATFORM_SKILLS,
  asCliInput,
  buildAgentCardForAgent,
  buildAgentCardMetadata,
  buildAgentRecordPayloads,
  buildPublishableAgentCard,
  buildRegistryRecordRequest,
  canonicalJson,
  deriveAgentCoreInvocationUrl,
  extractInlineAgentCard,
  extractRecordId,
  extractRegistryId,
  findNamedItem,
  loadDeployedResources,
  sha256Text,
  validatePublishableA2aUrl,
} from './agentcoreRegistry.js';
// EXT_HITL_V1 / EXT_HOTL_OBSERVABILITY_V1 / EXT_GUARDRAIL_EVENT_V1 now
// live in `@schemas/a2aModels/extensions.js`. They remain importable
// from `@operations/agentcoreRegistry.js` for backwards compatibility,
// but the operations barrel intentionally does NOT re-export them so
// the top-level package barrel has a single source of truth.
export type {
  AgentCoreDeployedResources,
  AgentCoreRegistryRecordRequest,
  AgentRecordPayload,
  BuildAgentCardForAgentOptions,
  BuildAgentRecordPayloadsOptions,
  BuildPublishableAgentCardOptions,
  BuildRegistryRecordRequestOptions,
  LoadDeployedResourcesOptions,
  PublishableAgentCard,
  PublishableAgentCardSkill,
  PublishableAgentIdentity,
  RegistryPublishableAgentCard,
  ValidatePublishableA2aUrlOptions,
} from './agentcoreRegistry.js';
