/**
 * LangChain interop adapters.
 *
 * Bridges this pod's local `LlmProviderPort` and `ToolExecutorPort`
 * (`@ports`) to LangChain's chat-model and structured-tool surfaces so
 * a real LangChain model (OpenAI, Bedrock, Anthropic, ...) can drive
 * any future agent without leaking LangChain types into the rest of the
 * codebase.
 *
 * Salvaged from the previous monolithic `src/orchestration/index.ts`
 * (`LangGraphAgentWorkflow` era) so the multi-agent
 * `OrchestratorEntryPoint` (in `entryPoint.ts`) can adopt these
 * adapters the moment an agent needs real LLM / tool execution. Lives
 * in its own module to keep `index.ts` a thin barrel.
 * @public
 */
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { BaseMessage } from '@langchain/core/messages';
import { tool as createLangChainTool } from '@langchain/core/tools';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { z } from 'zod';

import type { TenantId, ToolId } from '@domain/index.js';
import type { LlmMessage, LlmProviderPort, LlmRequest, LlmResponse, ToolExecutorPort } from '@ports/index.js';

const DEFAULT_MAX_OUTPUT_BYTES = 16_384;
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Tool metadata injected into LangChain structured-tool factories.
 * @public
 */
export interface LangGraphToolDescriptor {
  readonly description: string;
  readonly inputSchema?: Readonly<Record<string, unknown>>;
  readonly toolId: ToolId;
}

/**
 * Minimal LangChain chat-model surface required by the local LLM port adapter.
 *
 * Structurally compatible with `BaseChatModel` from
 * `@langchain/core/language_models/chat_models` without importing it
 * (keeps `@langchain/core` an optional peer dep at type level).
 * @public
 */
export interface LangChainChatModelLike {
  readonly invoke: (
    messages: readonly BaseMessage[],
    options?: Readonly<Record<string, unknown>>,
  ) => Promise<BaseMessage>;
}

/**
 * Construction options for {@link LangChainChatModelAdapter}.
 * @public
 */
export interface LangChainChatModelAdapterOptions {
  readonly model: LangChainChatModelLike;
  readonly modelName?: string;
}

/**
 * Options for exposing local tool executors as LangChain structured tools.
 * @public
 */
export interface LangChainStructuredToolsOptions {
  readonly maxOutputBytes?: number;
  readonly tenantId: TenantId;
  readonly timeoutMs?: number;
  readonly toolCatalog: readonly LangGraphToolDescriptor[];
  readonly tools: ToolExecutorPort;
}

/**
 * Adapter from any LangChain chat model to this pod's `LlmProviderPort`.
 *
 * Use when a real LangChain-backed model needs to satisfy the local
 * `LlmProviderPort` contract (e.g. Inside a future agent that adopts
 * the ReAct pattern).
 * @public
 */
export class LangChainChatModelAdapter implements LlmProviderPort {
  readonly #model: LangChainChatModelLike;
  readonly #modelName: string | undefined;

  /**
   * Create the adapter.
   * @param options - Adapter options.
   */
  public constructor(options: LangChainChatModelAdapterOptions) {
    this.#model = options.model;
    this.#modelName = options.modelName;
  }

  /**
   * Complete a local LLM request through the wrapped LangChain chat model.
   * @param request - LLM request.
   * @returns LLM response.
   */
  public async complete(request: LlmRequest): Promise<LlmResponse> {
    const langChainMessages = toLangChainMessages(request.messages);
    const response = await this.#model.invoke(langChainMessages, buildLangChainInvokeOptions(request));
    const message = fromLangChainMessage(response);

    return {
      content: message.content,
      model: this.#modelName ?? request.model,
      stopReason: isLangChainToolCall(response) ? 'tool_use' : 'stop',
      usage: {
        completionTokens: message.content.length,
        promptTokens: request.messages.reduce((total, requestMessage) => total + requestMessage.content.length, 0),
      },
    };
  }

  /**
   * Adapter health probe.
   * @returns Always-ok health (the underlying LangChain model is assumed healthy).
   */
  public health(): Promise<{ readonly ok: boolean }> {
    return Promise.resolve({ ok: true });
  }
}

/**
 * Convert this pod's `LlmMessage`s to LangChain message instances.
 * @param messages - Local messages.
 * @returns LangChain messages, in the same order.
 * @public
 */
export function toLangChainMessages(messages: readonly LlmMessage[]): BaseMessage[] {
  return messages.map((message) => {
    switch (message.role) {
      case 'assistant': {
        return new AIMessage(message.content);
      }
      case 'system': {
        return new SystemMessage(message.content);
      }
      case 'user': {
        return new HumanMessage(message.content);
      }
    }
  });
}

/**
 * Convert a LangChain message to this pod's `LlmMessage` shape.
 *
 * Tool-call messages are serialised into the
 * `{"type":"tool_request","toolId":"...","arguments":{...}}` JSON
 * envelope expected by the local assistant-action parser.
 * @param message - LangChain message.
 * @returns Local message.
 * @public
 */
export function fromLangChainMessage(message: BaseMessage): LlmMessage {
  if (isLangChainToolCall(message)) {
    const toolCall = message.tool_calls[0];

    if (toolCall === undefined) {
      return {
        content: langChainContentToString(message.content),
        role: 'assistant',
      };
    }

    return {
      content: JSON.stringify({
        arguments: normalizeToolArguments(toolCall.args),
        toolId: toolCall.name,
        type: 'tool_request',
      }),
      role: 'assistant',
    };
  }

  switch (message.type) {
    case 'ai': {
      return {
        content: langChainContentToString(message.content),
        role: 'assistant',
      };
    }
    case 'human': {
      return {
        content: langChainContentToString(message.content),
        role: 'user',
      };
    }
    case 'system': {
      return {
        content: langChainContentToString(message.content),
        role: 'system',
      };
    }
    case 'tool': {
      return {
        content: langChainContentToString(message.content),
        role: 'user',
      };
    }
    default: {
      return {
        content: langChainContentToString(message.content),
        role: 'assistant',
      };
    }
  }
}

/**
 * Wrap each entry in the supplied `toolCatalog` as a LangChain
 * `StructuredToolInterface` backed by the local `ToolExecutorPort`.
 *
 * Sandbox arguments (`tenantId`, `timeoutMs`, `maxOutputBytes`) are
 * forwarded into every `tools.execute(...)` call so per-tenant quotas
 * and step budgets stay enforced.
 * @param options - Tool factory options.
 * @returns LangChain structured tools, in catalog order.
 * @public
 */
export function createLangChainStructuredTools(options: LangChainStructuredToolsOptions): StructuredToolInterface[] {
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return options.toolCatalog.map((toolDescriptor) =>
    createLangChainTool(
      async (argumentsValue) => {
        const result = await options.tools.execute({
          arguments: normalizeToolArguments(argumentsValue),
          maxOutputBytes,
          tenantId: options.tenantId,
          timeoutMs,
          toolId: toolDescriptor.toolId,
        });

        return JSON.stringify(result);
      },
      {
        description: toolDescriptor.description,
        name: String(toolDescriptor.toolId),
        schema: z.object({}).catchall(z.unknown()),
      },
    ),
  );
}

function buildLangChainInvokeOptions(request: LlmRequest): Readonly<Record<string, unknown>> {
  const options: Record<string, unknown> = {};

  if (request.maxTokens !== undefined) {
    options['maxTokens'] = request.maxTokens;
  }

  if (request.stopSequences !== undefined) {
    options['stop'] = request.stopSequences;
  }

  if (request.temperature !== undefined) {
    options['temperature'] = request.temperature;
  }

  return options;
}

function isLangChainToolCall(
  message: BaseMessage,
): message is AIMessage & { readonly tool_calls: NonNullable<AIMessage['tool_calls']> } {
  return message instanceof AIMessage && message.tool_calls !== undefined && message.tool_calls.length > 0;
}

function langChainContentToString(content: BaseMessage['content']): string {
  return typeof content === 'string' ? content : JSON.stringify(content);
}

function normalizeToolArguments(value: unknown): Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : { input: value };
}
