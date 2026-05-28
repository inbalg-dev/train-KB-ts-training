import type { ConverseCommand, ConverseCommandOutput } from '@aws-sdk/client-bedrock-runtime';
import { describe, expect, it, vi } from 'vitest';

import { BedrockConverseAdapter, type BedrockConverseClientLike } from '../bedrockConverse.js';

function makeClient(output: ConverseCommandOutput): {
  readonly client: BedrockConverseClientLike;
  readonly send: ReturnType<typeof vi.fn>;
} {
  const send = vi.fn((_command: ConverseCommand) => Promise.resolve(output));
  return { client: { send }, send };
}

describe('BedrockConverseAdapter', () => {
  it('partitions system messages and forwards inferenceConfig', async () => {
    const { client, send } = makeClient({
      $metadata: {},
      output: {
        message: { role: 'assistant', content: [{ text: 'hi from bedrock' }] },
      },
      stopReason: 'end_turn',
      usage: { inputTokens: 11, outputTokens: 4, totalTokens: 15 },
      metrics: { latencyMs: 0 },
    });

    const adapter = new BedrockConverseAdapter({
      defaultModel: 'anthropic.claude-3-5-sonnet-20240620-v1:0',
      client,
    });

    const response = await adapter.complete({
      model: '',
      messages: [
        { role: 'system', content: 'be concise' },
        { role: 'user', content: 'hello' },
        { role: 'assistant', content: 'sure' },
        { role: 'user', content: 'continue' },
      ],
      temperature: 0.3,
      maxTokens: 32,
      stopSequences: ['END'],
    });

    expect(send).toHaveBeenCalledTimes(1);
    const input = send.mock.calls[0]?.[0]?.input;
    expect(input?.modelId).toBe('anthropic.claude-3-5-sonnet-20240620-v1:0');
    expect(input?.system).toEqual([{ text: 'be concise' }]);
    expect(input?.messages).toEqual([
      { role: 'user', content: [{ text: 'hello' }] },
      { role: 'assistant', content: [{ text: 'sure' }] },
      { role: 'user', content: [{ text: 'continue' }] },
    ]);
    expect(input?.inferenceConfig).toEqual({
      temperature: 0.3,
      maxTokens: 32,
      stopSequences: ['END'],
    });

    expect(response).toEqual({
      model: 'anthropic.claude-3-5-sonnet-20240620-v1:0',
      content: 'hi from bedrock',
      stopReason: 'stop',
      usage: { promptTokens: 11, completionTokens: 4 },
    });
  });

  it('omits system and inferenceConfig when not needed', async () => {
    const { client, send } = makeClient({
      $metadata: {},
      output: { message: { role: 'assistant', content: [{ text: '' }] } },
      stopReason: 'end_turn',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      metrics: { latencyMs: 0 },
    });
    const adapter = new BedrockConverseAdapter({ defaultModel: 'model-x', client });
    await adapter.complete({
      model: 'model-x',
      messages: [{ role: 'user', content: 'hi' }],
    });
    const input = send.mock.calls[0]?.[0]?.input;
    expect(input?.system).toBeUndefined();
    expect(input?.inferenceConfig).toBeUndefined();
  });

  it('maps Bedrock stopReason variants', async () => {
    const cases: readonly (readonly [
      ConverseCommandOutput['stopReason'],
      'stop' | 'length' | 'content_filter' | 'tool_use',
    ])[] = [
      ['end_turn', 'stop'],
      ['stop_sequence', 'stop'],
      ['max_tokens', 'length'],
      ['tool_use', 'tool_use'],
      ['content_filtered', 'content_filter'],
      ['guardrail_intervened', 'content_filter'],
    ];

    for (const [reason, expected] of cases) {
      const { client } = makeClient({
        $metadata: {},
        output: { message: { role: 'assistant', content: [{ text: '' }] } },
        stopReason: reason,
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        metrics: { latencyMs: 0 },
      });
      const adapter = new BedrockConverseAdapter({ defaultModel: 'm', client });
      const response = await adapter.complete({ model: 'm', messages: [] });
      expect(response.stopReason).toBe(expected);
    }
  });

  it('reports health by issuing a minimal Converse', async () => {
    const { client, send } = makeClient({
      $metadata: {},
      output: { message: { role: 'assistant', content: [{ text: 'p' }] } },
      stopReason: 'end_turn',
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      metrics: { latencyMs: 0 },
    });
    const adapter = new BedrockConverseAdapter({ defaultModel: 'm', client });
    const health = await adapter.health();
    expect(health.ok).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const input = send.mock.calls[0]?.[0]?.input;
    expect(input?.inferenceConfig?.maxTokens).toBe(1);
  });

  it('reports unhealthy when the client throws', async () => {
    const send = vi.fn(
      (_command: ConverseCommand): Promise<ConverseCommandOutput> => Promise.reject(new Error('access denied')),
    );
    const adapter = new BedrockConverseAdapter({
      defaultModel: 'm',
      client: { send },
    });
    const health = await adapter.health();
    expect(health.ok).toBe(false);
    expect(health.reason).toContain('access denied');
  });
});
