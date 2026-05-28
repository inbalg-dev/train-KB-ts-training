/**
 * `createLlmProvider` — selects and constructs an `LlmProviderPort`
 * adapter using `config/models.yaml` plus the `LLM_PROVIDER` env
 * override. OSS deployments resolve to LiteLLM Proxy; AWS
 * deployments resolve to Bedrock Converse direct.
 * @public
 */
import type { LlmProviderPort } from '@ports/index.js';

import { BedrockConverseAdapter } from './bedrockConverse.js';
import { LlmProviderConfigError, loadModelsManifest } from './config.js';
import type { LlmProviderId, ModelsManifest } from './config.js';
import { LiteLLMProxyAdapter } from './litellmProxy.js';
import { MockLlmAdapter } from './mock.js';

/**
 * Options for `createLlmProvider`.
 * @public
 */
export interface CreateLlmProviderOptions {
  /**
   * Pre-loaded manifest.
   */
  readonly manifest: ModelsManifest;
  /**
   * Environment map to consult for the `LLM_PROVIDER` override and
   * adapter-specific knobs. Defaults to `process.env`.
   */
  readonly env?: NodeJS.ProcessEnv;
  /**
   * If true, the factory throws unless the env explicitly selects a
   * provider via `LLM_PROVIDER`. Used by composition roots that want
   * to preserve legacy deterministic behaviour when env is unset.
   */
  readonly requireExplicitEnv?: boolean;
}

/**
 * Options for `createConfiguredLlmProvider`.
 * @public
 */
export type CreateConfiguredLlmProviderOptions = Omit<CreateLlmProviderOptions, 'manifest'>;

function selectProviderId(manifest: ModelsManifest, env: NodeJS.ProcessEnv): LlmProviderId {
  const overrideRaw = env['LLM_PROVIDER'];
  if (typeof overrideRaw === 'string' && overrideRaw.length > 0) {
    const override = overrideRaw.toLowerCase() as LlmProviderId;
    const entry = manifest.providers.find((p) => p.id === override);
    if (entry === undefined) {
      throw new LlmProviderConfigError(`LLM_PROVIDER='${overrideRaw}' is not declared in the models manifest`);
    }
    if (!entry.enabled) {
      throw new LlmProviderConfigError(
        `LLM_PROVIDER='${overrideRaw}' is declared but not enabled in the models manifest`,
      );
    }
    return entry.id;
  }
  const fallback = manifest.providers.find((p) => p.id === manifest.defaultProvider && p.enabled);
  if (fallback === undefined) {
    throw new LlmProviderConfigError(
      `defaultProvider '${manifest.defaultProvider}' is missing or disabled in the models manifest`,
    );
  }
  return fallback.id;
}

function buildLiteLlm(defaultModel: string, env: NodeJS.ProcessEnv): LlmProviderPort {
  const proxyUrl = env['LITELLM_PROXY_URL'];
  if (typeof proxyUrl !== 'string' || proxyUrl.length === 0) {
    throw new LlmProviderConfigError("LITELLM_PROXY_URL must be set when provider 'litellm' is selected");
  }
  const apiKey = env['LITELLM_API_KEY'];
  if (typeof apiKey === 'string' && apiKey.length > 0) {
    return new LiteLLMProxyAdapter({ proxyUrl, apiKey, defaultModel });
  }
  return new LiteLLMProxyAdapter({ proxyUrl, defaultModel });
}

function buildBedrock(defaultModel: string, env: NodeJS.ProcessEnv): LlmProviderPort {
  const region = env['AWS_REGION'] ?? env['AWS_DEFAULT_REGION'];
  if (typeof region === 'string' && region.length > 0) {
    return new BedrockConverseAdapter({ defaultModel, region });
  }
  return new BedrockConverseAdapter({ defaultModel });
}

/* eslint-disable n/no-process-env -- Factory reads deployment environment once at boot; tests pass `env` explicitly. */
/**
 * Constructs the configured `LlmProviderPort` adapter.
 *
 * Selection order:
 *
 * 1. `LLM_PROVIDER` env (must name an enabled provider).
 * 2. `manifest.defaultProvider`.
 *
 * Required env per provider:
 *
 * - `litellm`: `LITELLM_PROXY_URL` (required), `LITELLM_API_KEY` (optional).
 * - `bedrock`: `AWS_REGION` (defaults to `us-east-1`) plus the
 *   standard AWS credential chain.
 * - `mock`: none.
 * @param options - Factory options.
 * @returns A constructed `LlmProviderPort` adapter.
 * @throws `LlmProviderConfigError` when env or manifest is invalid.
 */
export function createLlmProvider(options: CreateLlmProviderOptions): LlmProviderPort {
  const env = options.env ?? process.env;
  if (options.requireExplicitEnv === true) {
    const override = env['LLM_PROVIDER'];
    if (typeof override !== 'string' || override.length === 0) {
      throw new LlmProviderConfigError('LLM_PROVIDER must be set when requireExplicitEnv is true');
    }
  }
  const providerId = selectProviderId(options.manifest, env);
  const entry = options.manifest.providers.find((p) => p.id === providerId);
  if (entry === undefined) {
    throw new LlmProviderConfigError(`provider '${providerId}' missing from manifest after select`);
  }

  switch (providerId) {
    case 'litellm': {
      return buildLiteLlm(entry.defaultModel, env);
    }
    case 'bedrock': {
      return buildBedrock(entry.defaultModel, env);
    }
    case 'mock': {
      return new MockLlmAdapter({ defaultModel: entry.defaultModel });
    }
    default: {
      throw new LlmProviderConfigError(`unsupported provider id: ${String(providerId)}`);
    }
  }
}
/* eslint-enable n/no-process-env */

/**
 * Convenience helper: loads `config/models.yaml` and returns a
 * constructed `LlmProviderPort` based on the manifest plus the
 * `LLM_PROVIDER` env override. Composition roots use this as a
 * one-call wiring path.
 * @param options - Optional factory overrides.
 * @returns A constructed `LlmProviderPort` adapter.
 */
export async function createConfiguredLlmProvider(
  options: CreateConfiguredLlmProviderOptions = {},
): Promise<LlmProviderPort> {
  const manifest = await loadModelsManifest(options.env);
  return createLlmProvider({ manifest, ...options });
}
