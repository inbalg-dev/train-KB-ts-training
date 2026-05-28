/**
 * Contracts feature barrel — vertical-agent markdown contract loader.
 * @public
 */
export { AGENT_CONTRACT_REQUIRED_FILES, CONTRACT_REQUIRED_FILES } from './contracts.constants.js';
export type { AgentContractRequiredFile, ContractRequiredFile } from './contracts.constants.js';
export {
  extractAgentSummaryFromBundle,
  extractOrchestrationRelationships,
  extractSkills,
  extractSoulDescription,
} from './contractMarkdownExtractors.js';
export type { ContractDerivedAgentSummary } from './contractMarkdownExtractors.js';
export { ContractsError, ContractsMissingFilesError } from './contracts.errors.js';
export { loadContractBundle } from './contracts.service.js';
export type { LoadContractBundleOptions } from './contracts.service.js';
export type { ContractBundle, ContractFileBytes, ContractFileEntry } from './contracts.types.js';
export { ContractBundleSchema, ContractFileEntrySchema } from './contracts.zod.js';
export {
  AgentContractsDirectoryNotFoundError,
  loadAgentContractBundle,
  loadAgentContractBundles,
  toAgentContractsReference,
} from './agentContractsLoader.js';
export type { AgentContractsReference } from './agentContractsLoader.js';
