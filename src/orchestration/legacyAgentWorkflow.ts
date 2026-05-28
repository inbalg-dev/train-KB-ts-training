/**
 * Single-agent ReAct workflow (legacy path).
 *
 * Implements the deterministic `prepare → reason → act → observe → finalize`
 * loop the runtime's `RuntimeOrchestrator` calls into. Salvaged from
 * the previous monolithic `src/orchestration/index.ts` so the runtime
 * keeps working while the multi-agent `OrchestratorEntryPoint`
 * (in `entryPoint.ts`) takes over as the future direction.
 *
 * This module owns:
 *
 * - {@link DeterministicLlmProvider} — fixed-response `LlmProviderPort`
 *   for tests and local-default runs.
 * - {@link NoopToolExecutor} — `ToolExecutorPort` returning a non-zero
 *   result when no real sandbox is configured.
 * - {@link LangGraphAgentWorkflow} — the compiled 5-node graph.
 * - The assistant-action JSON envelope types
 *   ({@link LangGraphAgentRunRequest}, {@link LangGraphAgentRunResult},
 *   {@link LangGraphCompletionReason}, {@link LangGraphAgentNode},
 *   {@link LangGraphAgentStep}, {@link LangGraphAgentWorkflowOptions},
 *   {@link LangGraphRouteKind}).
 *
 * LangChain interop (chat-model adapter, message conversion, structured
 * tools) lives in the sibling `langchainAdapters.ts` module so this
 * file stays focused on the workflow itself.
 * @public
 */
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

import type { TenantId } from '@domain/index.js';
import type {
  LlmMessage,
  LlmProviderPort,
  LlmRequest,
  LlmResponse,
  ToolExecutorPort,
  ToolInvocation,
  ToolResult,
} from '@ports/index.js';

import {
  LangChainChatModelAdapter,
  type LangChainChatModelLike,
  type LangGraphToolDescriptor,
} from './langchainAdapters.js';

export type { LangGraphToolDescriptor } from './langchainAdapters.js';

/**
 * Route kind reported by {@link LangGraphAgentWorkflow.run}.
 * @public
 */
export type LangGraphRouteKind = 'langgraph_workflow';

/**
 * How a LangGraph workflow run terminated.
 *
 * - `completed` — the assistant produced a `final` action.
 * - `awaiting_human` — the step budget was reached without a final
 *   action; surfaces a clean handoff to a real HITL system.
 * - `failed` — the assistant produced an invalid action or no final
 *   response within the budget.
 * @public
 */
export type LangGraphCompletionReason = 'completed' | 'awaiting_human' | 'failed';

/**
 * Node names inside the LangGraph workflow.
 * @public
 */
export type LangGraphAgentNode = 'prepare' | 'reason' | 'act' | 'observe' | 'finalize';

/**
 * One step of the workflow, recorded for observability.
 * @public
 */
export interface LangGraphAgentStep {
  readonly node: LangGraphAgentNode;
  readonly summary: string;
}

/**
 * Inbound run request.
 * @public
 */
export interface LangGraphAgentRunRequest {
  readonly input: string;
  readonly tenantId: TenantId;
}

/**
 * Outbound run result.
 * @public
 */
export interface LangGraphAgentRunResult {
  readonly completionReason: LangGraphCompletionReason;
  readonly finalResponse: string;
  readonly routeKind: LangGraphRouteKind;
  readonly steps: readonly LangGraphAgentStep[];
  readonly tenantId: TenantId;
}

/**
 * Construction options for {@link LangGraphAgentWorkflow}.
 * @public
 */
export interface LangGraphAgentWorkflowOptions {
  readonly langChainModel?: LangChainChatModelLike;
  readonly langChainModelName?: string;
  readonly llm?: LlmProviderPort;
  readonly maxOutputBytes?: number;
  readonly maxSteps?: number;
  readonly model?: string;
  readonly systemPrompt?: string;
  readonly toolCatalog?: readonly LangGraphToolDescriptor[];
  readonly timeoutMs?: number;
  readonly tools?: ToolExecutorPort;
}

interface FinalAssistantAction {
  readonly response: string;
  readonly type: 'final';
}

interface ToolRequestAssistantAction {
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly toolId: string;
  readonly type: 'tool_request';
}

interface InvalidAssistantAction {
  readonly reason: string;
  readonly type: 'invalid';
}

type AssistantAction = FinalAssistantAction | ToolRequestAssistantAction | InvalidAssistantAction;

const DEFAULT_MAX_OUTPUT_BYTES = 16_384;
const DEFAULT_MAX_STEPS = 8;
const DEFAULT_MODEL = 'deterministic-local';
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_SYSTEM_PROMPT =
  'You are an IT operations agent. Respond with JSON: ' +
  '{"type":"final","response":"..."} or ' +
  '{"type":"tool_request","toolId":"...","arguments":{...}}.';

const LangGraphAgentStateAnnotation = Annotation.Root({
  completionReason: Annotation<LangGraphCompletionReason | undefined>({
    reducer: (_left, right) => right,
  }),
  finalResponse: Annotation<string | undefined>({
    reducer: (_left, right) => right,
  }),
  input: Annotation<string>({
    default: () => '',
    reducer: (_left, right) => right,
  }),
  lastAction: Annotation<AssistantAction | undefined>({
    reducer: (_left, right) => right,
  }),
  messages: Annotation<readonly LlmMessage[], readonly LlmMessage[]>({
    default: () => [],
    reducer: (left, right) => [...left, ...right],
  }),
  pendingToolResult: Annotation<ToolResult | undefined>({
    reducer: (_left, right) => right,
  }),
  stepCount: Annotation<number>({
    default: () => 0,
    reducer: (_left, right) => right,
  }),
  steps: Annotation<readonly LangGraphAgentStep[], readonly LangGraphAgentStep[]>({
    default: () => [],
    reducer: (left, right) => [...left, ...right],
  }),
  tenantId: Annotation<TenantId>({
    reducer: (_left, right) => right,
  }),
});

type LangGraphAgentAnnotationState = typeof LangGraphAgentStateAnnotation.State;
type LangGraphAgentAnnotationUpdate = typeof LangGraphAgentStateAnnotation.Update;

/**
 * Deterministic local LLM provider for tests and local runtime defaults.
 * @public
 */
export class DeterministicLlmProvider implements LlmProviderPort {
  readonly #response: string;

  /**
   * Create a deterministic provider.
   * @param response - JSON response returned from every completion call.
   */
  public constructor(response = '{"type":"final","response":"deterministic response"}') {
    this.#response = response;
  }

  /**
   * Return the frozen completion response.
   * @param request - LLM request.
   * @returns Deterministic LLM response.
   */
  public complete(request: LlmRequest): Promise<LlmResponse> {
    return Promise.resolve({
      content: this.#response,
      model: request.model,
      stopReason: 'stop',
      usage: {
        completionTokens: this.#response.length,
        promptTokens: request.messages.reduce((total, message) => total + message.content.length, 0),
      },
    });
  }

  /**
   * Local health.
   * @returns Always-ok status.
   */
  public health(): Promise<{ readonly ok: boolean }> {
    return Promise.resolve({ ok: true });
  }
}

/**
 * Tool executor used when no sandbox executor is configured.
 * @public
 */
export class NoopToolExecutor implements ToolExecutorPort {
  /**
   * Return a non-zero result for unconfigured tools.
   * @param invocation - Tool invocation.
   * @returns No-op tool result.
   */
  public execute(invocation: ToolInvocation): Promise<ToolResult> {
    return Promise.resolve({
      durationMs: 0,
      exitCode: 1,
      stderr: 'No tool executor configured.',
      stdout: '',
      toolId: invocation.toolId,
      truncated: false,
    });
  }

  /**
   * Local health.
   * @returns Always-ok status.
   */
  public health(): Promise<{ readonly ok: boolean }> {
    return Promise.resolve({ ok: true });
  }
}

/**
 * Single-agent LangGraph workflow.
 *
 * Drives the `prepare → reason → act → observe → finalize` cycle with
 * a step budget, tool catalog, and assistant-action JSON envelope.
 * The default `RuntimeOrchestrator` constructs one of these per call.
 * @public
 */
export class LangGraphAgentWorkflow {
  readonly #graph: ReturnType<LangGraphAgentWorkflow['buildGraph']>;
  readonly #llm: LlmProviderPort;
  readonly #maxOutputBytes: number;
  readonly #maxSteps: number;
  readonly #model: string;
  readonly #systemPrompt: string;
  readonly #timeoutMs: number;
  readonly #toolById: ReadonlyMap<string, LangGraphToolDescriptor>;
  readonly #toolCatalog: readonly LangGraphToolDescriptor[];
  readonly #tools: ToolExecutorPort;

  /**
   * Build the workflow.
   * @param options - Workflow options.
   */
  public constructor(options: LangGraphAgentWorkflowOptions = {}) {
    this.#llm = options.llm ?? buildDefaultLlm(options);
    this.#maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
    this.#maxSteps = Math.max(1, options.maxSteps ?? DEFAULT_MAX_STEPS);
    this.#model = options.model ?? DEFAULT_MODEL;
    this.#systemPrompt = options.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#toolCatalog = options.toolCatalog ?? [];
    this.#toolById = new Map(this.#toolCatalog.map((tool) => [tool.toolId, tool]));
    this.#tools = options.tools ?? new NoopToolExecutor();
    this.#graph = this.buildGraph();
  }

  /**
   * Run the agent graph.
   * @param request - Workflow run request.
   * @returns Workflow result.
   */
  public async run(request: LangGraphAgentRunRequest): Promise<LangGraphAgentRunResult> {
    const initialState = {
      completionReason: undefined,
      finalResponse: undefined,
      input: request.input,
      lastAction: undefined,
      messages: [] as readonly LlmMessage[],
      pendingToolResult: undefined,
      stepCount: 0,
      steps: [] as readonly LangGraphAgentStep[],
      tenantId: request.tenantId,
    };
    const state = await this.#graph.invoke(initialState);

    return {
      completionReason: state.completionReason ?? 'failed',
      finalResponse: state.finalResponse ?? 'Workflow ended without a final response.',
      routeKind: 'langgraph_workflow',
      steps: state.steps,
      tenantId: state.tenantId,
    };
  }

  private buildGraph() {
    return new StateGraph(LangGraphAgentStateAnnotation)
      .addNode('prepare', this.prepare)
      .addNode('reason', this.reason)
      .addNode('act', this.act)
      .addNode('observe', this.observe)
      .addNode('finalize', this.finalize)
      .addEdge(START, 'prepare')
      .addEdge('prepare', 'reason')
      .addConditionalEdges('reason', (state) => this.routeAfterReason(state), {
        act: 'act',
        finalize: 'finalize',
      })
      .addEdge('act', 'observe')
      .addConditionalEdges('observe', (state) => this.routeAfterObserve(state), {
        finalize: 'finalize',
        reason: 'reason',
      })
      .addEdge('finalize', END)
      .compile({ name: 'va-op-alpha-langgraph-agent' });
  }

  private readonly prepare = (state: LangGraphAgentAnnotationState): LangGraphAgentAnnotationUpdate => ({
    messages: [
      { content: buildSystemPrompt(this.#systemPrompt, this.#toolCatalog), role: 'system' },
      { content: state.input, role: 'user' },
    ],
    stepCount: state.stepCount + 1,
    steps: [{ node: 'prepare', summary: 'Prepared system and user messages.' }],
  });

  private readonly reason = async (state: LangGraphAgentAnnotationState): Promise<LangGraphAgentAnnotationUpdate> => {
    const response = await this.#llm.complete({
      messages: state.messages,
      model: this.#model,
      temperature: 0,
    });
    const action = this.validateAssistantAction(parseAssistantAction(response.content));

    return {
      lastAction: action,
      messages: [{ content: response.content, role: 'assistant' }],
      stepCount: state.stepCount + 1,
      steps: [{ node: 'reason', summary: summarizeAction(action) }],
    };
  };

  private readonly act = async (state: LangGraphAgentAnnotationState): Promise<LangGraphAgentAnnotationUpdate> => {
    const action = state.lastAction;

    if (action?.type !== 'tool_request') {
      return {
        stepCount: state.stepCount + 1,
        steps: [{ node: 'act', summary: 'Skipped tool execution.' }],
      };
    }
    const tool = this.#toolById.get(action.toolId);

    if (tool === undefined) {
      return {
        lastAction: {
          reason: `Unknown or unavailable tool requested: ${action.toolId}`,
          type: 'invalid',
        },
        stepCount: state.stepCount + 1,
        steps: [{ node: 'act', summary: `Rejected unknown tool ${action.toolId}.` }],
      };
    }

    const result = await this.#tools.execute({
      arguments: action.arguments,
      maxOutputBytes: this.#maxOutputBytes,
      tenantId: state.tenantId,
      timeoutMs: this.#timeoutMs,
      toolId: tool.toolId,
    });

    return {
      pendingToolResult: result,
      stepCount: state.stepCount + 1,
      steps: [{ node: 'act', summary: `Executed tool ${action.toolId}.` }],
    };
  };

  private readonly observe = (state: LangGraphAgentAnnotationState): LangGraphAgentAnnotationUpdate => {
    const result = state.pendingToolResult;
    const observation =
      result === undefined
        ? 'Tool observation unavailable.'
        : `Tool ${result.toolId} exited ${result.exitCode}.\ndurationMs: ${result.durationMs}\ntruncated: ${String(result.truncated)}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`;

    return {
      messages: [{ content: observation, role: 'user' }],
      pendingToolResult: undefined,
      stepCount: state.stepCount + 1,
      steps: [{ node: 'observe', summary: 'Fed tool observation back to the model.' }],
    };
  };

  private readonly finalize = (state: LangGraphAgentAnnotationState): LangGraphAgentAnnotationUpdate => {
    const action = state.lastAction;

    if (action?.type === 'final') {
      return {
        completionReason: 'completed',
        finalResponse: action.response,
        steps: [{ node: 'finalize', summary: 'Completed with final response.' }],
      };
    }

    if (action?.type === 'invalid') {
      return {
        completionReason: 'failed',
        finalResponse: action.reason,
        steps: [{ node: 'finalize', summary: 'Stopped on invalid assistant response.' }],
      };
    }

    if (state.stepCount >= this.#maxSteps && state.completionReason === undefined) {
      return {
        completionReason: 'awaiting_human',
        finalResponse: 'Step budget reached before completion.',
        steps: [{ node: 'finalize', summary: 'Stopped because the step budget was reached.' }],
      };
    }

    return {
      completionReason: 'failed',
      finalResponse: 'Workflow ended before the assistant produced a final response.',
      steps: [{ node: 'finalize', summary: 'Stopped without final response.' }],
    };
  };

  private routeAfterReason(state: LangGraphAgentAnnotationState): 'act' | 'finalize' {
    if (state.stepCount >= this.#maxSteps) {
      return 'finalize';
    }

    return state.lastAction?.type === 'tool_request' ? 'act' : 'finalize';
  }

  private routeAfterObserve(state: LangGraphAgentAnnotationState): 'reason' | 'finalize' {
    return state.stepCount >= this.#maxSteps ? 'finalize' : 'reason';
  }

  private validateAssistantAction(action: AssistantAction): AssistantAction {
    if (action.type !== 'tool_request') {
      return action;
    }

    return this.#toolById.has(action.toolId)
      ? action
      : {
          reason: `Unknown or unavailable tool requested: ${action.toolId}`,
          type: 'invalid',
        };
  }
}

function buildDefaultLlm(options: LangGraphAgentWorkflowOptions): LlmProviderPort {
  if (options.langChainModel === undefined) {
    return new DeterministicLlmProvider();
  }

  return options.langChainModelName === undefined
    ? new LangChainChatModelAdapter({ model: options.langChainModel })
    : new LangChainChatModelAdapter({
        model: options.langChainModel,
        modelName: options.langChainModelName,
      });
}

function buildSystemPrompt(basePrompt: string, toolCatalog: readonly LangGraphToolDescriptor[]): string {
  if (toolCatalog.length === 0) {
    return `${basePrompt}\n\nAvailable tools: none. Do not request tools unless they are listed here.`;
  }

  const tools = toolCatalog
    .map((tool) => {
      const schema = tool.inputSchema === undefined ? 'unspecified' : JSON.stringify(tool.inputSchema);

      return `- ${tool.toolId}: ${tool.description}; arguments: ${schema}`;
    })
    .join('\n');

  return `${basePrompt}\n\nAvailable tools:\n${tools}`;
}

function parseAssistantAction(content: string): AssistantAction {
  try {
    const parsed = JSON.parse(content) as unknown;

    if (isFinalAssistantAction(parsed)) {
      return parsed;
    }

    if (isToolRequestAssistantAction(parsed)) {
      return parsed;
    }

    return {
      reason: 'Assistant response did not match the workflow schema.',
      type: 'invalid',
    };
  } catch (error) {
    return {
      reason: error instanceof Error ? error.message : 'Assistant response was not valid JSON.',
      type: 'invalid',
    };
  }
}

function isFinalAssistantAction(value: unknown): value is FinalAssistantAction {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as Readonly<Record<string, unknown>>)['type'] === 'final' &&
    typeof (value as Readonly<Record<string, unknown>>)['response'] === 'string'
  );
}

function isToolRequestAssistantAction(value: unknown): value is ToolRequestAssistantAction {
  if (
    value === null ||
    typeof value !== 'object' ||
    (value as Readonly<Record<string, unknown>>)['type'] !== 'tool_request' ||
    typeof (value as Readonly<Record<string, unknown>>)['toolId'] !== 'string'
  ) {
    return false;
  }

  const argumentsValue = (value as Readonly<Record<string, unknown>>)['arguments'];

  return argumentsValue !== null && typeof argumentsValue === 'object' && !Array.isArray(argumentsValue);
}

function summarizeAction(action: AssistantAction): string {
  if (action.type === 'final') {
    return 'Received final response.';
  }

  if (action.type === 'tool_request') {
    return `Requested tool ${action.toolId}.`;
  }

  return action.reason;
}
