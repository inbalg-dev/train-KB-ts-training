import { describe, expect, it, vi } from 'vitest';

import { LiteLLMProxyAdapter } from '../litellmProxy.js';

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status });
}

function makeOnce(body: Record<string, unknown>, status = 200): typeof fetch {
  return () => Promise.resolve(jsonResponse(body, status));
}

function asString(input: string | URL | Request): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

function bodyAsString(init: RequestInit | undefined): string {
  const body = init?.body;
  return typeof body === 'string' ? body : '';
}

describe('LiteLLMProxyAdapter', () => {
  it('maps an OpenAI-shaped chat completion to LlmResponse', async () => {
    const fetchMock = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      expect(asString(input)).toBe('https://proxy.example/v1/chat/completions');
      expect(init?.method).toBe('POST');
      const headers = init?.headers as Record<string, string>;
      expect(headers['authorization']).toBe('Bearer test-key');
      const parsed = JSON.parse(bodyAsString(init)) as Record<string, unknown>;
      expect(parsed['model']).toBe('gpt-4o-mini');
      expect(parsed['temperature']).toBe(0.2);
      expect(parsed['max_tokens']).toBe(64);
      expect(parsed['stop']).toEqual(['END']);
      expect(parsed['messages']).toEqual([
        { role: 'system', content: 'be concise' },
        { role: 'user', content: 'hello' },
      ]);
      return Promise.resolve(
        jsonResponse({
          model: 'gpt-4o-mini',
          choices: [{ finish_reason: 'stop', message: { content: 'world' } }],
          usage: { prompt_tokens: 7, completion_tokens: 3 },
        }),
      );
    });

    const adapter = new LiteLLMProxyAdapter({
      proxyUrl: 'https://proxy.example/',
      apiKey: 'test-key',
      defaultModel: 'gpt-4o-mini',
      fetch: fetchMock,
    });

    const response = await adapter.complete({
      model: '',
      messages: [
        { role: 'system', content: 'be concise' },
        { role: 'user', content: 'hello' },
      ],
      temperature: 0.2,
      maxTokens: 64,
      stopSequences: ['END'],
    });

    expect(response).toEqual({
      model: 'gpt-4o-mini',
      content: 'world',
      stopReason: 'stop',
      usage: { promptTokens: 7, completionTokens: 3 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps finish_reason variants to stopReason', async () => {
    for (const [finish, expected] of [
      ['length', 'length'],
      ['content_filter', 'content_filter'],
      ['tool_calls', 'tool_use'],
      ['function_call', 'tool_use'],
      ['unknown', 'stop'],
    ] as const) {
      const adapter = new LiteLLMProxyAdapter({
        proxyUrl: 'https://proxy.example',
        defaultModel: 'm',
        fetch: makeOnce({ choices: [{ finish_reason: finish, message: { content: '' } }] }),
      });
      const response = await adapter.complete({ model: 'm', messages: [] });
      expect(response.stopReason).toBe(expected);
    }
  });

  it('omits Authorization when no apiKey is provided', async () => {
    const fetchMock = vi.fn((_input: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers['authorization']).toBeUndefined();
      return Promise.resolve(jsonResponse({ choices: [{ finish_reason: 'stop', message: { content: 'ok' } }] }));
    });
    const adapter = new LiteLLMProxyAdapter({
      proxyUrl: 'https://proxy.example',
      defaultModel: 'm',
      fetch: fetchMock,
    });
    await adapter.complete({ model: '', messages: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws when proxy returns a non-2xx status', async () => {
    const fetchMock = (() =>
      Promise.resolve(
        new Response('boom', { status: 503, statusText: 'Service Unavailable' }),
      )) as unknown as typeof fetch;
    const adapter = new LiteLLMProxyAdapter({
      proxyUrl: 'https://proxy.example',
      defaultModel: 'm',
      fetch: fetchMock,
    });
    await expect(adapter.complete({ model: 'm', messages: [] })).rejects.toThrow(/503/u);
  });

  it('reports health from /health/liveliness', async () => {
    const fetchMock = vi.fn((input: string | URL | Request) => {
      expect(asString(input)).toBe('https://proxy.example/health/liveliness');
      return Promise.resolve(new Response('ok', { status: 200 }));
    });
    const adapter = new LiteLLMProxyAdapter({
      proxyUrl: 'https://proxy.example',
      defaultModel: 'm',
      fetch: fetchMock,
    });
    const health = await adapter.health();
    expect(health.ok).toBe(true);
    expect(health.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('reports unhealthy when /health/liveliness fails', async () => {
    const fetchMock = (() => Promise.resolve(new Response('nope', { status: 500 }))) as unknown as typeof fetch;
    const adapter = new LiteLLMProxyAdapter({
      proxyUrl: 'https://proxy.example',
      defaultModel: 'm',
      fetch: fetchMock,
    });
    const health = await adapter.health();
    expect(health.ok).toBe(false);
    expect(health.reason).toContain('500');
  });
});
