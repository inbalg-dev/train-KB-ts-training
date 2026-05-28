/**
 * LiteLLM Proxy adapter — fulfils `LlmProviderPort` against a LiteLLM
 * Proxy (OpenAI-compatible HTTP gateway). This is the OSS-portable
 * provider path: a user-hosted LiteLLM Proxy mediates any upstream
 * model (OpenAI, Anthropic, Bedrock, Ollama, vLLM, ...).
 * @public
 * @remarks Reference: https://docs.litellm.ai/docs/simple_proxy. The
 * adapter calls `POST {proxyUrl}/v1/chat/completions` with the
 * OpenAI request shape and maps `choices[0].message.content`,
 * `finish_reason`, and `usage` onto `LlmResponse`.
 */
import type { LlmMessage, LlmProviderPort, LlmRequest, LlmResponse } from '@ports/index.js';

/**
 * LiteLLM Proxy adapter options.
 * @public
 */
export interface LiteLLMProxyAdapterOptions {
  /**
   * Base URL of the LiteLLM Proxy, e.g. `https://litellm.example.com`.
   * Trailing slashes are stripped before path concatenation.
   */
  readonly proxyUrl: string;
  /**
   * Bearer token presented as `Authorization: Bearer <token>`.
   */
  readonly apiKey?: string;
  /**
   * Default model name forwarded when `LlmRequest.model` is empty.
   */
  readonly defaultModel: string;
  /**
   * Per-request timeout in milliseconds. Defaults to 60_000.
   */
  readonly timeoutMs?: number;
  /**
   * Injectable `fetch` implementation. Defaults to the global `fetch`.
   */
  readonly fetch?: typeof fetch;
}

interface OpenAIChatCompletionChoice {
  readonly finish_reason?: string;
  readonly message?: { readonly content?: string };
}

interface OpenAIChatCompletionResponse {
  readonly model?: string;
  readonly choices?: readonly OpenAIChatCompletionChoice[];
  readonly usage?: {
    readonly prompt_tokens?: number;
    readonly completion_tokens?: number;
  };
}

const DEFAULT_TIMEOUT_MS = 60_000;

function toOpenAiMessages(
  messages: readonly LlmMessage[],
): readonly { readonly role: 'system' | 'user' | 'assistant'; readonly content: string }[] {
  return messages.map((message) => ({ role: message.role, content: message.content }));
}

function mapFinishReason(reason: string | undefined): LlmResponse['stopReason'] {
  if (reason === 'length') {
    return 'length';
  }
  if (reason === 'content_filter') {
    return 'content_filter';
  }
  if (reason === 'tool_calls' || reason === 'function_call') {
    return 'tool_use';
  }
  return 'stop';
}

function joinUrl(base: string, suffix: string): string {
  const trimmed = base.replace(/\/+$/u, '');
  const normalised = suffix.startsWith('/') ? suffix : `/${suffix}`;
  return `${trimmed}${normalised}`;
}

/**
 * Calls a LiteLLM Proxy via its OpenAI-compatible
 * `/v1/chat/completions` endpoint.
 * @public
 */
export class LiteLLMProxyAdapter implements LlmProviderPort {
  readonly #proxyUrl: string;
  readonly #apiKey: string | undefined;
  readonly #defaultModel: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  /**
   * Creates a LiteLLM Proxy adapter.
   * @param options - Adapter configuration.
   */
  public constructor(options: LiteLLMProxyAdapterOptions) {
    if (options.proxyUrl.length === 0) {
      throw new Error('LiteLLMProxyAdapter requires a non-empty proxyUrl');
    }
    if (options.defaultModel.length === 0) {
      throw new Error('LiteLLMProxyAdapter requires a non-empty defaultModel');
    }
    this.#proxyUrl = options.proxyUrl;
    this.#apiKey = options.apiKey;
    this.#defaultModel = options.defaultModel;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /**
   * Issues a chat completion against the configured LiteLLM Proxy.
   * @param request - LLM request envelope.
   * @returns Completion response envelope.
   */
  public async complete(request: LlmRequest): Promise<LlmResponse> {
    const model = request.model.length > 0 ? request.model : this.#defaultModel;
    const body: Record<string, unknown> = {
      model,
      messages: toOpenAiMessages(request.messages),
    };
    if (request.temperature !== undefined) {
      body['temperature'] = request.temperature;
    }
    if (request.maxTokens !== undefined) {
      body['max_tokens'] = request.maxTokens;
    }
    if (request.stopSequences !== undefined && request.stopSequences.length > 0) {
      body['stop'] = [...request.stopSequences];
    }

    const url = joinUrl(this.#proxyUrl, '/v1/chat/completions');
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json',
    };
    if (this.#apiKey !== undefined && this.#apiKey.length > 0) {
      headers['authorization'] = `Bearer ${this.#apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.#timeoutMs);

    let response: Response;
    try {
      response = await this.#fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown fetch error';
      throw new Error(`LiteLLM proxy request failed: ${reason}`, { cause: error });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`LiteLLM proxy returned ${String(response.status)} ${response.statusText}: ${text}`);
    }

    const payload = (await response.json()) as OpenAIChatCompletionResponse;
    const choice = payload.choices?.[0];
    const content = choice?.message?.content ?? '';
    const stopReason = mapFinishReason(choice?.finish_reason);

    return {
      model: payload.model ?? model,
      content,
      stopReason,
      usage: {
        promptTokens: payload.usage?.prompt_tokens ?? 0,
        completionTokens: payload.usage?.completion_tokens ?? 0,
      },
    };
  }

  /**
   * Probes the LiteLLM Proxy `/health/liveliness` endpoint.
   * @returns Liveness indicator.
   */
  public async health(): Promise<{
    readonly ok: boolean;
    readonly latencyMs?: number;
    readonly reason?: string;
  }> {
    const url = joinUrl(this.#proxyUrl, '/health/liveliness');
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.#timeoutMs);
    try {
      const response = await this.#fetch(url, { method: 'GET', signal: controller.signal });
      const latencyMs = Date.now() - startedAt;
      if (!response.ok) {
        return { ok: false, latencyMs, reason: `status ${String(response.status)}` };
      }
      return { ok: true, latencyMs };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown fetch error';
      return { ok: false, reason };
    } finally {
      clearTimeout(timer);
    }
  }
}
