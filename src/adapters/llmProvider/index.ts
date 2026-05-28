/**
 * `LlmProviderPort` adapter barrel.
 *
 * Two production adapters and one test adapter:
 *
 * - `LiteLLMProxyAdapter` — OSS-portable path. Calls a user-hosted
 *   LiteLLM Proxy via its OpenAI-compatible HTTP API. Selected when
 *   `LLM_PROVIDER=litellm` or as the manifest default.
 * - `BedrockConverseAdapter` — AWS-native path. Calls
 *   `@aws-sdk/client-bedrock-runtime` `ConverseCommand` directly.
 *   Selected when `LLM_PROVIDER=bedrock` (typically on AgentCore /
 *   Lambda / EKS deployments).
 * - `MockLlmAdapter` — deterministic adapter for tests and local
 *   defaults.
 *
 * The `createLlmProvider` factory (and the convenience
 * `createConfiguredLlmProvider`) resolves the choice from
 * `config/models.yaml` plus the `LLM_PROVIDER` env override.
 * @public
 */
export { BedrockConverseAdapter } from './bedrockConverse.js';
export type { BedrockConverseAdapterOptions, BedrockConverseClientLike } from './bedrockConverse.js';
export { LlmProviderConfigError, loadModelsManifest, parseModelsManifest } from './config.js';
export type { LlmProviderCapability, LlmProviderId, LlmProviderManifestEntry, ModelsManifest } from './config.js';
export { createConfiguredLlmProvider, createLlmProvider } from './factory.js';
export type { CreateConfiguredLlmProviderOptions, CreateLlmProviderOptions } from './factory.js';
export { LiteLLMProxyAdapter } from './litellmProxy.js';
export type { LiteLLMProxyAdapterOptions } from './litellmProxy.js';
export { MockLlmAdapter } from './mock.js';
export type { MockLlmAdapterOptions } from './mock.js';
