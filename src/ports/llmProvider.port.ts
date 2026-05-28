/**
 * `LlmProviderPort` — calls a chat-completion-style LLM.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.4. Adapters
 * (`@adapters/llmProvider/bedrock`, `@adapters/llmProvider/mock`) MUST be
 * wrappable in the `CircuitBreakerPort` (G-AD-4). The `DeterministicLlmStub`
 * tests use the same port to seed tests with frozen completions.
 */

/**
 * One message in an LLM chat completion.
 * @public
 */
export interface LlmMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

/**
 * Input to {@link LlmProviderPort.complete}.
 * @public
 */
export interface LlmRequest {
  readonly model: string;
  readonly messages: readonly LlmMessage[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly stopSequences?: readonly string[];
}

/**
 * LLM completion response.
 * @public
 */
export interface LlmResponse {
  readonly model: string;
  readonly content: string;
  readonly stopReason: 'stop' | 'length' | 'content_filter' | 'tool_use';
  readonly usage: {
    readonly promptTokens: number;
    readonly completionTokens: number;
  };
}

/**
 * Chat-completion port.
 * @public
 */
export interface LlmProviderPort {
  /**
   * Issues a chat completion against the configured model.
   * @param request - LLM request envelope.
   * @returns Completion response envelope.
   */
  complete: (request: LlmRequest) => Promise<LlmResponse>;

  /**
   * Health probe (G-AD-3).
   * @returns Liveness indicator with optional latency and reason fields.
   */
  health: () => Promise<{
    readonly ok: boolean;
    readonly latencyMs?: number;
    readonly reason?: string;
  }>;
}
