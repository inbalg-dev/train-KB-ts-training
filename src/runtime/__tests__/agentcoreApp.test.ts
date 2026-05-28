import { describe, expect, it } from 'vitest';

import { AgentCoreUnavailableError, createAgentCoreRuntimeApp } from '../index.js';
import type { AgentCoreModuleLoader } from '../index.js';

const presentAgentCoreLoader: AgentCoreModuleLoader = () =>
  Promise.resolve({
    BedrockAgentRuntimeClient: class {
      public send(command: unknown): Promise<unknown> {
        return Promise.resolve({ command, completion: 'ok' });
      }
    },
    InvokeAgentCommand: class {
      public constructor(readonly input: unknown) {}
    },
  });

describe('P2-12 optional AgentCore wrapper', () => {
  it('throws a typed error when the optional AWS SDK is unavailable', async () => {
    const app = createAgentCoreRuntimeApp({
      loader: () => Promise.reject(new Error('module not found')),
      region: 'us-east-1',
    });

    await expect(
      app.invoke({
        agentAliasId: 'alias-1',
        agentId: 'agent-1',
        inputText: 'hello',
        sessionId: 'session-1',
      }),
    ).rejects.toMatchObject({
      kind: 'sdk_not_installed',
      name: 'AgentCoreUnavailableError',
      packageName: '@aws-sdk/client-bedrock-agent-runtime',
    });
    await expect(
      app.invoke({
        agentAliasId: 'alias-1',
        agentId: 'agent-1',
        inputText: 'hello',
        sessionId: 'session-1',
      }),
    ).rejects.toBeInstanceOf(AgentCoreUnavailableError);
  });

  it('invokes AgentCore when the AWS SDK module is present', async () => {
    const app = createAgentCoreRuntimeApp({ loader: presentAgentCoreLoader, region: 'us-east-1' });

    await expect(
      app.invoke({
        agentAliasId: 'alias-1',
        agentId: 'agent-1',
        inputText: 'hello',
        sessionId: 'session-1',
      }),
    ).resolves.toMatchObject({
      response: {
        completion: 'ok',
      },
    });
  });
});
