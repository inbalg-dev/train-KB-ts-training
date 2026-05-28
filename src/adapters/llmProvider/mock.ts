/**
 * Mock `LlmProviderPort` adapter — deterministic, dependency-free
 * provider used for tests and local default wiring.
 * @public
 * @remarks Distinct from `@orchestration` `DeterministicLlmProvider`
 * (which is wired into the legacy ReAct workflow). This adapter lives
 * in the adapters layer so the factory can return it without
 * crossing the orchestration to adapters boundary.
 */
import type { LlmProviderPort, LlmRequest, LlmResponse } from '@ports/index.js';

/**
 * Mock adapter options.
 * @public
 */
export interface MockLlmAdapterOptions {
  /**
   * Fixed response content. Defaults to a minimal final-response JSON
   * payload that satisfies the ReAct workflow's assistant action parser.
   */
  readonly response?: string;
  /**
   * Model name echoed back on every completion. Defaults to `mock-1`.
   */
  readonly defaultModel?: string;
}

const DEFAULT_RESPONSE = '{"type":"final","response":"deterministic response"}';
const DEFAULT_MODEL = 'mock-1';

/**
 * Deterministic in-memory `LlmProviderPort` implementation.
 * @public
 */
export class MockLlmAdapter implements LlmProviderPort {
  readonly #response: string;
  readonly #defaultModel: string;

  /**
   * Creates a mock adapter.
   * @param options - Mock adapter configuration.
   */
  public constructor(options: MockLlmAdapterOptions = {}) {
    this.#response = options.response ?? DEFAULT_RESPONSE;
    this.#defaultModel = options.defaultModel ?? DEFAULT_MODEL;
  }

  /**
   * Returns the frozen response. Token usage echoes input/output lengths
   * so circuit-breaker and budget tests can assert non-zero numbers.
   * @param request - LLM request envelope.
   * @returns Deterministic completion response.
   */
  public complete(request: LlmRequest): Promise<LlmResponse> {
    return Promise.resolve({
      model: request.model.length > 0 ? request.model : this.#defaultModel,
      content: this.#response,
      stopReason: 'stop',
      usage: {
        promptTokens: request.messages.reduce((total, message) => total + message.content.length, 0),
        completionTokens: this.#response.length,
      },
    });
  }

  /**
   * Always healthy — the mock has no external dependency.
   * @returns Liveness indicator.
   */
  public health(): Promise<{
    readonly ok: boolean;
    readonly latencyMs?: number;
    readonly reason?: string;
  }> {
    return Promise.resolve({ ok: true, latencyMs: 0 });
  }
}
