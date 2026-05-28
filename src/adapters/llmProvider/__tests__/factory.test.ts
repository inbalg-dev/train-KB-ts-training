import { describe, expect, it } from 'vitest';

import { BedrockConverseAdapter } from '../bedrockConverse.js';
import { LlmProviderConfigError, parseModelsManifest, type ModelsManifest } from '../config.js';
import { createLlmProvider } from '../factory.js';
import { LiteLLMProxyAdapter } from '../litellmProxy.js';
import { MockLlmAdapter } from '../mock.js';

const manifestYaml = `
providers:
  - id: litellm
    enabled: true
    defaultModel: gpt-4o-mini
  - id: bedrock
    enabled: true
    defaultModel: anthropic.claude-3-5-sonnet-20240620-v1:0
  - id: mock
    enabled: true
    defaultModel: mock-1
defaultProvider: litellm
`;

function manifest(): ModelsManifest {
  return parseModelsManifest(manifestYaml);
}

describe('createLlmProvider', () => {
  it('returns the default provider (litellm) when no env override is set', () => {
    const provider = createLlmProvider({
      manifest: manifest(),
      env: { LITELLM_PROXY_URL: 'https://proxy.example' },
    });
    expect(provider).toBeInstanceOf(LiteLLMProxyAdapter);
  });

  it('honours LLM_PROVIDER=bedrock', () => {
    const provider = createLlmProvider({
      manifest: manifest(),
      env: { LLM_PROVIDER: 'bedrock', AWS_REGION: 'us-east-1' },
    });
    expect(provider).toBeInstanceOf(BedrockConverseAdapter);
  });

  it('honours LLM_PROVIDER=mock', () => {
    const provider = createLlmProvider({
      manifest: manifest(),
      env: { LLM_PROVIDER: 'mock' },
    });
    expect(provider).toBeInstanceOf(MockLlmAdapter);
  });

  it('throws when LLM_PROVIDER names an unknown provider', () => {
    expect(() =>
      createLlmProvider({
        manifest: manifest(),
        env: { LLM_PROVIDER: 'azure' },
      }),
    ).toThrow(LlmProviderConfigError);
  });

  it('throws when LLM_PROVIDER names a disabled provider', () => {
    const disabled = parseModelsManifest(`
providers:
  - id: litellm
    enabled: false
    defaultModel: gpt-4o-mini
  - id: mock
    enabled: true
    defaultModel: mock-1
defaultProvider: mock
`);
    expect(() => createLlmProvider({ manifest: disabled, env: { LLM_PROVIDER: 'litellm' } })).toThrow(/not enabled/u);
  });

  it('throws when LiteLLM is selected but LITELLM_PROXY_URL is missing', () => {
    expect(() => createLlmProvider({ manifest: manifest(), env: {} })).toThrow(/LITELLM_PROXY_URL/u);
  });

  it('throws when requireExplicitEnv is true and LLM_PROVIDER is unset', () => {
    expect(() =>
      createLlmProvider({
        manifest: manifest(),
        env: { LITELLM_PROXY_URL: 'https://proxy.example' },
        requireExplicitEnv: true,
      }),
    ).toThrow(/LLM_PROVIDER must be set/u);
  });
});

describe('parseModelsManifest', () => {
  it('rejects manifests without providers', () => {
    expect(() => parseModelsManifest('defaultProvider: mock\n')).toThrow(LlmProviderConfigError);
  });

  it('rejects an unknown defaultProvider', () => {
    expect(() =>
      parseModelsManifest(`
providers:
  - id: mock
    enabled: true
    defaultModel: mock-1
defaultProvider: azure
`),
    ).toThrow(/defaultProvider/u);
  });

  it('rejects a defaultProvider not listed in providers', () => {
    expect(() =>
      parseModelsManifest(`
providers:
  - id: mock
    enabled: true
    defaultModel: mock-1
defaultProvider: bedrock
`),
    ).toThrow(/not in the providers list/u);
  });

  it('parses optional profile knobs (temperature, maxTokens, capabilities)', () => {
    const parsed = parseModelsManifest(`
providers:
  - id: litellm
    enabled: true
    defaultModel: gpt-4o-mini
    temperature: 0
    maxTokens: 4096
    capabilities:
      - reasoning
      - tool_calling
  - id: mock
    enabled: true
    defaultModel: mock-1
defaultProvider: litellm
`);
    const litellm = parsed.providers.find((p) => p.id === 'litellm');
    expect(litellm?.temperature).toBe(0);
    expect(litellm?.maxTokens).toBe(4096);
    expect(litellm?.capabilities).toEqual(['reasoning', 'tool_calling']);
    const mock = parsed.providers.find((p) => p.id === 'mock');
    expect(mock?.temperature).toBeUndefined();
    expect(mock?.maxTokens).toBeUndefined();
    expect(mock?.capabilities).toBeUndefined();
  });

  it('rejects a negative temperature', () => {
    expect(() =>
      parseModelsManifest(`
providers:
  - id: mock
    enabled: true
    defaultModel: mock-1
    temperature: -0.1
defaultProvider: mock
`),
    ).toThrow(/temperature/u);
  });

  it('rejects a non-integer maxTokens', () => {
    expect(() =>
      parseModelsManifest(`
providers:
  - id: mock
    enabled: true
    defaultModel: mock-1
    maxTokens: 12.5
defaultProvider: mock
`),
    ).toThrow(/maxTokens/u);
  });

  it('rejects an unknown capability tag', () => {
    expect(() =>
      parseModelsManifest(`
providers:
  - id: mock
    enabled: true
    defaultModel: mock-1
    capabilities:
      - banana
defaultProvider: mock
`),
    ).toThrow(/capabilities/u);
  });
});
