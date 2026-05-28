/**
 * Unit tests for the native AgentCore Registry payload helpers.
 *
 * Mirrors `tests/unit/test_agentcore_registry.py` on the Python pod.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  type AgentCoreDeployedResources,
  type PublishableAgentIdentity,
  buildAgentCardForAgent,
  buildAgentRecordPayloads,
  buildPublishableAgentCard,
  buildRegistryRecordRequest,
  canonicalJson,
  DEFAULT_RECORD_NAME,
  DEFAULT_REGISTRY_NAME,
  deriveAgentCoreInvocationUrl,
  extractInlineAgentCard,
  extractRecordId,
  extractRegistryId,
  findNamedItem,
  loadDeployedResources,
  sha256Text,
  validatePublishableA2aUrl,
} from '../agentcoreRegistry.js';

function deployedFixture(): AgentCoreDeployedResources {
  return {
    runtimeId: 'runtime-id',
    runtimeArn: 'runtime-arn',
    memoryId: 'memory-id',
    memoryArn: 'memory-arn',
    gatewayId: 'gateway-id',
    gatewayArn: 'gateway-arn',
    gatewayUrl: 'https://gateway.example.com/mcp',
    stackName: 'stack-name',
  };
}

function helloAgentIdentity(): PublishableAgentIdentity {
  return {
    name: 'hello_agent',
    version: '0.1.0',
    skillId: 'hello-greet',
    skillName: 'Hello Greeter',
    skillDescription: 'Deterministic greeter built on a 2-node LangGraph (plan -> respond).',
    a2aMethods: ['hello/say', 'hello/status'],
  };
}

function echoAgentIdentity(): PublishableAgentIdentity {
  return {
    name: 'echo_agent',
    version: '0.1.0',
    skillId: 'echo-transform',
    skillName: 'Echo Transformer',
    skillDescription: 'Applies deterministic text transforms to upstream agent output.',
    a2aMethods: ['echo/status', 'echo/transform'],
  };
}

describe('agentcoreRegistry payload helpers', () => {
  it('buildPublishableAgentCard includes the agentcore metadata block', () => {
    const card = buildPublishableAgentCard({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
    });

    expect(card.url).toBe('https://runtime.example.com/a2a');
    expect(card['x-va-op-alpha'].agentcore).toBeDefined();
    expect(card['x-va-op-alpha'].agentcore?.['runtimeArn']).toBe('runtime-arn');
    expect(card['x-va-op-alpha'].agentcore?.['gatewayUrl']).toBe('https://gateway.example.com/mcp');
  });

  it('buildPublishableAgentCard prepends pod platform skills before agent skills', () => {
    const card = buildPublishableAgentCard({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
      agentSkills: ['hello_greeter', 'echo_transformer'],
    });

    const ids = card.skills.map((skill) => skill.id);
    expect(ids).toContain('contract_loading');
    expect(ids).toContain('hello_greeter');
    expect(ids).toContain('echo_transformer');
    expect(ids.indexOf('contract_loading')).toBeLessThan(ids.indexOf('hello_greeter'));
  });

  it('buildRegistryRecordRequest embeds stable A2A inline card with matching SHA-256', () => {
    const card = buildPublishableAgentCard({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
    });
    const request = buildRegistryRecordRequest({ agentCard: card, recordName: 'VaOpAlpha' });

    expect(request.descriptorType).toBe('A2A');
    const inline = request.descriptors.a2a.agentCard.inlineContent;
    const decoded = JSON.parse(inline) as { url: string };
    expect(decoded.url).toBe('https://runtime.example.com/a2a');
    expect(request.agentCardSha256).toBe(sha256Text(canonicalJson(card)));
  });

  it('buildRegistryRecordRequest produces byte-stable inlineContent across builds', () => {
    const card = buildPublishableAgentCard({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
    });
    const first = buildRegistryRecordRequest({ agentCard: card });
    const second = buildRegistryRecordRequest({ agentCard: card });
    expect(first.descriptors.a2a.agentCard.inlineContent).toBe(second.descriptors.a2a.agentCard.inlineContent);
    expect(first.agentCardSha256).toBe(second.agentCardSha256);
  });

  it('validatePublishableA2aUrl refuses localhost URLs without the override', () => {
    expect(() => {
      validatePublishableA2aUrl('http://localhost:18080/a2a');
    }).toThrow(/HTTPS|localhost/);
  });

  it('validatePublishableA2aUrl refuses private IP addresses', () => {
    expect(() => {
      validatePublishableA2aUrl('https://10.0.0.1/a2a');
    }).toThrow(/private/);
  });

  it('validatePublishableA2aUrl accepts public HTTPS URLs', () => {
    expect(() => {
      validatePublishableA2aUrl('https://runtime.example.com/a2a');
    }).not.toThrow();
  });

  it('validatePublishableA2aUrl honours allowLocalUrl for local fixtures', () => {
    expect(() => {
      validatePublishableA2aUrl('http://localhost:18080/a2a', { allowLocalUrl: true });
    }).not.toThrow();
  });

  it('canonicalJson sorts keys recursively and minifies', () => {
    const value = {
      banana: 1,
      apple: { zebra: true, aardvark: [3, 1, 2] },
    };
    expect(canonicalJson(value)).toBe('{"apple":{"aardvark":[3,1,2],"zebra":true},"banana":1}');
  });

  it('extractInlineAgentCard parses inlineContent from a get-registry-record response', () => {
    const payload = {
      descriptors: {
        a2a: {
          agentCard: {
            inlineContent: '{"name":"va-op-alpha-ts"}',
          },
        },
      },
    };
    expect(extractInlineAgentCard(payload)['name']).toBe('va-op-alpha-ts');
  });

  it('extractInlineAgentCard throws when the inline content is missing', () => {
    expect(() => extractInlineAgentCard({ descriptors: {} })).toThrow(/inline A2A AgentCard/);
  });

  it('extractRecordId finds the first matching key, walking nested registryRecord', () => {
    expect(extractRecordId({ recordId: 'rec-1' })).toBe('rec-1');
    expect(extractRecordId({ registryRecord: { id: 'rec-2' } })).toBe('rec-2');
    expect(() => extractRecordId({})).toThrow(/Unable to find registry record ID/);
  });

  it('extractRegistryId finds the first matching key, walking nested registry', () => {
    expect(extractRegistryId({ registryId: 'reg-1' })).toBe('reg-1');
    expect(extractRegistryId({ registry: { id: 'reg-2' } })).toBe('reg-2');
    expect(() => extractRegistryId({})).toThrow(/Unable to find registry ID/);
  });

  it('findNamedItem returns the first item whose name matches', () => {
    const items = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
    expect(findNamedItem(items, 'b')).toEqual({ name: 'b' });
    expect(findNamedItem(items, 'z')).toBeUndefined();
  });

  it('exposes TS-suffixed default registry and record names', () => {
    expect(DEFAULT_REGISTRY_NAME).toBe('VaOpAlphaTsRegistry');
    expect(DEFAULT_REGISTRY_NAME.toLowerCase()).toContain('ts');
    expect(DEFAULT_RECORD_NAME).toBe('VaOpAlphaTs');
  });

  it('buildAgentCardForAgent emits a registry-strict card scoped to one agent', () => {
    const card = buildAgentCardForAgent({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
      agent: helloAgentIdentity(),
    });

    expect(card.name).toBe('hello_agent');
    expect(card.version).toBe('0.1.0');
    expect(card.url).toBe('https://runtime.example.com/a2a');
    expect(card.taskUrl).toBe('https://runtime.example.com/a2a');
    expect(card.provider.organization).toBeDefined();
    expect(card.capabilities).toEqual({ streaming: true, pushNotifications: true });
    expect(card.skills).toHaveLength(1);
    expect(card.skills[0]?.id).toBe('hello-greet');
    expect(card.skills[0]?.tags).toContain('va-op-alpha-ts');
    expect(card.supportedInterfaces[0]?.protocolBinding).toBe('JSONRPC');
    expect(card.supportedInterfaces[0]?.url).toBe('https://runtime.example.com/a2a');
  });

  it('buildAgentCardForAgent omits all fields AWS A2A v0.3 schema rejects', () => {
    const card = buildAgentCardForAgent({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
      agent: helloAgentIdentity(),
    });
    const json = structuredClone(card) as unknown as Record<string, unknown>;

    for (const bannedField of [
      'securitySchemes',
      'security',
      'documentationUrl',
      'preferredTransport',
      'additionalInterfaces',
      'supportsAuthenticatedExtendedCard',
      'x-va-op-alpha',
    ]) {
      expect(json).not.toHaveProperty(bannedField);
    }
    const skill = (json['skills'] as readonly Record<string, unknown>[])[0]!;
    for (const bannedField of ['inputModes', 'outputModes', 'examples']) {
      expect(skill).not.toHaveProperty(bannedField);
    }
    const capabilities = json['capabilities'] as Record<string, unknown>;
    for (const bannedField of ['stateTransitionHistory', 'extensions']) {
      expect(capabilities).not.toHaveProperty(bannedField);
    }
    const provider = json['provider'] as Record<string, unknown>;
    expect(provider).toHaveProperty('organization');
    expect(provider).not.toHaveProperty('name');
    expect(provider).not.toHaveProperty('supportEmail');
  });

  it('buildRegistryRecordRequest pins schemaVersion to "0.3"', () => {
    const card = buildAgentCardForAgent({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
      agent: helloAgentIdentity(),
    });
    const request = buildRegistryRecordRequest({ agentCard: card, recordName: 'hello_agent' });
    expect(request.descriptors.a2a.agentCard.schemaVersion).toBe('0.3');
  });

  it('buildAgentRecordPayloads produces one record per agent, named after the agent', () => {
    const payloads = buildAgentRecordPayloads({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
      agents: [helloAgentIdentity(), echoAgentIdentity()],
    });

    expect(payloads).toHaveLength(2);
    const [hello, echo] = payloads;
    expect(hello?.recordRequest.name).toBe('hello_agent');
    expect(hello?.recordRequest.descriptorType).toBe('A2A');
    expect(hello?.recordRequest.recordVersion).toBe('0.1.0');
    expect(echo?.recordRequest.name).toBe('echo_agent');
    expect(echo?.agentCard.name).toBe('echo_agent');
    expect(hello?.recordRequest.agentCardSha256).not.toBe(echo?.recordRequest.agentCardSha256);
  });

  it('buildAgentRecordPayloads is byte-stable across runs for the same agent identity', () => {
    const first = buildAgentRecordPayloads({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
      agents: [helloAgentIdentity()],
    });
    const second = buildAgentRecordPayloads({
      a2aUrl: 'https://runtime.example.com/a2a',
      deployedResources: deployedFixture(),
      agents: [helloAgentIdentity()],
    });
    expect(first[0]?.recordRequest.agentCardSha256).toBe(second[0]?.recordRequest.agentCardSha256);
    expect(first[0]?.recordRequest.descriptors.a2a.agentCard.inlineContent).toBe(
      second[0]?.recordRequest.descriptors.a2a.agentCard.inlineContent,
    );
  });

  it('deriveAgentCoreInvocationUrl matches the canonical AgentCore data-plane URL', () => {
    const url = deriveAgentCoreInvocationUrl(
      'arn:aws:bedrock-agentcore:us-east-1:975050352202:runtime/va_op_alpha_ts_dev-qm5gSKEsRG',
    );
    expect(url).toBe(
      'https://bedrock-agentcore.us-east-1.amazonaws.com/runtimes/va_op_alpha_ts_dev-qm5gSKEsRG/invocations?accountId=975050352202',
    );
  });

  it('deriveAgentCoreInvocationUrl rejects non-AgentCore ARNs', () => {
    expect(() => deriveAgentCoreInvocationUrl('arn:aws:s3:::not-a-runtime')).toThrow(/not an AgentCore Runtime ARN/);
  });

  it('buildAgentCardForAgent rejects local URLs by default', () => {
    expect(() =>
      buildAgentCardForAgent({
        a2aUrl: 'http://localhost:8080/a2a',
        deployedResources: deployedFixture(),
        agent: helloAgentIdentity(),
      }),
    ).toThrow(/HTTPS|localhost/);
  });

  it('loadDeployedResources reads runtime, memory, gateway, and stack from deployed-state.json', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'agentcore-registry-test-'));
    const filePath = path.join(directory, 'deployed-state.json');
    const payload = {
      targets: {
        default: {
          resources: {
            stackName: 'VaOpAlpha',
            runtimes: { VaOpAlpha: { runtimeId: 'r-1', runtimeArn: 'arn:r' } },
            memories: { VaOpAlphaMemory: { memoryId: 'm-1', memoryArn: 'arn:m' } },
            mcp: {
              gateways: {
                VaOpAlphaGateway: {
                  gatewayId: 'g-1',
                  gatewayArn: 'arn:g',
                  gatewayUrl: 'https://gateway.example.com/mcp',
                },
              },
            },
          },
        },
      },
    };
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Temp-directory path built locally for this test.
    await writeFile(filePath, JSON.stringify(payload), { encoding: 'utf8' });
    try {
      const resources = await loadDeployedResources(filePath);
      expect(resources.runtimeId).toBe('r-1');
      expect(resources.memoryArn).toBe('arn:m');
      expect(resources.gatewayUrl).toBe('https://gateway.example.com/mcp');
      expect(resources.stackName).toBe('VaOpAlpha');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('loadDeployedResources throws when the requested target is missing', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'agentcore-registry-test-'));
    const filePath = path.join(directory, 'deployed-state.json');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Temp-directory path built locally for this test.
    await writeFile(filePath, JSON.stringify({ targets: {} }), { encoding: 'utf8' });
    try {
      await expect(loadDeployedResources(filePath, { target: 'default' })).rejects.toThrow(
        /target 'default' not found/,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
