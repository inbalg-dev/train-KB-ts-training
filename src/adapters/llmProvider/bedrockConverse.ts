/**
 * AWS Bedrock direct adapter — fulfils `LlmProviderPort` via
 * `@aws-sdk/client-bedrock-runtime` `ConverseCommand`. This is the
 * AWS-deployment path: no proxy, no extra hop, IAM-authenticated.
 * @public
 * @remarks Bedrock Converse splits `system` messages into a
 * top-level `system` array and routes only `user`/`assistant` turns
 * through `messages`. `inferenceConfig` carries temperature,
 * maxTokens, and stopSequences. See
 * https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html.
 */
import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ConverseCommandInput,
  type ConverseCommandOutput,
  type Message,
  type SystemContentBlock,
} from '@aws-sdk/client-bedrock-runtime';

import type { LlmProviderPort, LlmRequest, LlmResponse } from '@ports/index.js';

/**
 * Minimal Bedrock Runtime client surface used by
 * `BedrockConverseAdapter`. Lets tests pass a stub without pulling
 * the full SDK type surface into the constructor signature.
 * @public
 */
export interface BedrockConverseClientLike {
  send: (command: ConverseCommand) => Promise<ConverseCommandOutput>;
}

/**
 * Bedrock Converse adapter options.
 * @public
 */
export interface BedrockConverseAdapterOptions {
  /**
   * AWS region the Bedrock Runtime client targets. Defaults to
   * `AWS_REGION` env or `us-east-1`.
   */
  readonly region?: string;
  /**
   * Default Bedrock model id when `LlmRequest.model` is empty
   * (e.g. `anthropic.claude-3-5-sonnet-20240620-v1:0`).
   */
  readonly defaultModel: string;
  /**
   * Pre-built Bedrock Runtime client. When omitted, the adapter
   * constructs one with default credential resolution.
   */
  readonly client?: BedrockConverseClientLike;
}

function mapStopReason(reason: ConverseCommandOutput['stopReason']): LlmResponse['stopReason'] {
  if (reason === 'max_tokens') {
    return 'length';
  }
  if (reason === 'content_filtered' || reason === 'guardrail_intervened') {
    return 'content_filter';
  }
  if (reason === 'tool_use') {
    return 'tool_use';
  }
  return 'stop';
}

interface PartitionedMessages {
  readonly system: SystemContentBlock[];
  readonly messages: Message[];
}

function partitionMessages(request: LlmRequest): PartitionedMessages {
  const system: SystemContentBlock[] = [];
  const messages: Message[] = [];
  for (const message of request.messages) {
    if (message.role === 'system') {
      system.push({ text: message.content });
      continue;
    }
    messages.push({
      role: message.role,
      content: [{ text: message.content }],
    });
  }
  return { system, messages };
}

function extractText(output: ConverseCommandOutput): string {
  const content = output.output?.message?.content;
  if (!Array.isArray(content)) {
    return '';
  }
  const parts: string[] = [];
  for (const block of content) {
    if (typeof block.text === 'string') {
      parts.push(block.text);
    }
  }
  return parts.join('');
}

/* eslint-disable n/no-process-env -- Adapter reads AWS_REGION at construction; tests inject `client` directly. */
function defaultRegion(explicit: string | undefined): string {
  if (explicit !== undefined && explicit.length > 0) {
    return explicit;
  }
  const fromEnvironment = process.env['AWS_REGION'];
  if (typeof fromEnvironment === 'string' && fromEnvironment.length > 0) {
    return fromEnvironment;
  }
  return 'us-east-1';
}
/* eslint-enable n/no-process-env */

/**
 * Calls AWS Bedrock Runtime `ConverseCommand` directly.
 * @public
 */
export class BedrockConverseAdapter implements LlmProviderPort {
  readonly #client: BedrockConverseClientLike;
  readonly #defaultModel: string;

  /**
   * Creates a Bedrock Converse adapter.
   * @param options - Adapter configuration.
   */
  public constructor(options: BedrockConverseAdapterOptions) {
    if (options.defaultModel.length === 0) {
      throw new Error('BedrockConverseAdapter requires a non-empty defaultModel');
    }
    this.#defaultModel = options.defaultModel;
    this.#client = options.client ?? new BedrockRuntimeClient({ region: defaultRegion(options.region) });
  }

  /**
   * Issues a Converse call against the configured Bedrock model.
   * @param request - LLM request envelope.
   * @returns Completion response envelope.
   */
  public async complete(request: LlmRequest): Promise<LlmResponse> {
    const modelId = request.model.length > 0 ? request.model : this.#defaultModel;
    const partitioned = partitionMessages(request);
    const inferenceConfig: NonNullable<ConverseCommandInput['inferenceConfig']> = {};
    if (request.temperature !== undefined) {
      inferenceConfig.temperature = request.temperature;
    }
    if (request.maxTokens !== undefined) {
      inferenceConfig.maxTokens = request.maxTokens;
    }
    if (request.stopSequences !== undefined && request.stopSequences.length > 0) {
      inferenceConfig.stopSequences = [...request.stopSequences];
    }

    const commandInput: ConverseCommandInput = {
      modelId,
      messages: partitioned.messages,
    };
    if (partitioned.system.length > 0) {
      commandInput.system = partitioned.system;
    }
    if (Object.keys(inferenceConfig).length > 0) {
      commandInput.inferenceConfig = inferenceConfig;
    }

    const command = new ConverseCommand(commandInput);
    const output = await this.#client.send(command);
    const content = extractText(output);
    const stopReason = mapStopReason(output.stopReason);

    return {
      model: modelId,
      content,
      stopReason,
      usage: {
        promptTokens: output.usage?.inputTokens ?? 0,
        completionTokens: output.usage?.outputTokens ?? 0,
      },
    };
  }

  /**
   * Probes Bedrock with a minimal Converse call (1 output token).
   *
   * Cheap but real: validates region, credentials, and model access.
   * @returns Liveness indicator.
   */
  public async health(): Promise<{
    readonly ok: boolean;
    readonly latencyMs?: number;
    readonly reason?: string;
  }> {
    const startedAt = Date.now();
    try {
      const command = new ConverseCommand({
        modelId: this.#defaultModel,
        messages: [{ role: 'user', content: [{ text: 'ping' }] }],
        inferenceConfig: { maxTokens: 1 },
      });
      await this.#client.send(command);
      return { ok: true, latencyMs: Date.now() - startedAt };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown bedrock error';
      return { ok: false, reason };
    }
  }
}
