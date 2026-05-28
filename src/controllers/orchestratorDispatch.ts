/**
 * Orchestrator dispatch for `message/send` and `message/stream`.
 *
 * Mirrors the Python pod's `controllers.http.a2a._send_message_via_orchestrator`
 * and `_send_message_to_agent` routing: when the JSON-RPC method is
 * `message/send` or `message/stream`, the dispatcher checks for
 * `target_agent` — if absent the request goes through the
 * multi-agent {@link OrchestratorEntryPoint}; if present the request
 * falls through to the per-agent registry dispatch.
 *
 * The module also provides a lightweight in-memory A2A task store
 * (`A2ATaskStore`) that tracks tasks and produces the spec-shaped
 * envelope (`id`, `contextId`, `status`, `history`, `artifacts`,
 * `metadata`) expected by A2A callers.
 * @public
 */
import { randomUUID } from 'node:crypto';

import type { OrchestratorEntryPoint, OrchestratorInvocationResult } from '@orchestration/index.js';
import type { ProtocolJsonRpcRequest } from '@protocols/index.js';

/**
 * A2A task status envelope (spec-faithful subset).
 * @public
 */
export interface A2ATaskStatus {
  readonly state: string;
  readonly timestamp: string;
}

/**
 * A2A text message part.
 * @public
 */
export interface A2AMessagePart {
  readonly kind: 'text';
  readonly text: string;
}

/**
 * A2A message shape.
 * @public
 */
export interface A2AMessage {
  readonly messageId: string;
  readonly role: 'user' | 'agent';
  readonly parts: readonly A2AMessagePart[];
  readonly taskId: string;
}

/**
 * A2A artifact.
 * @public
 */
export interface A2AArtifact {
  readonly artifactId: string;
  readonly name: string;
  readonly parts: readonly A2AMessagePart[];
  readonly lastChunk: boolean;
}

/**
 * Full A2A task envelope returned by dispatch.
 * @public
 */
export interface A2ATask {
  readonly id: string;
  readonly contextId: string;
  readonly status: A2ATaskStatus;
  readonly history: readonly A2AMessage[];
  readonly artifacts: readonly A2AArtifact[];
  readonly metadata: Readonly<Record<string, unknown>>;
}

/**
 * In-memory A2A task store.
 *
 * Mirrors the Python pod's `A2ATaskStore` for contract coverage.
 * Production callers will replace this with a persistent store.
 * @public
 */
export class A2ATaskStore {
  readonly #tasks = new Map<string, A2ATask>();

  /**
   * Retrieve a task by id.
   * @param taskId - Task identifier.
   * @returns The stored task, or `undefined` if not found.
   */
  public get(taskId: string): A2ATask | undefined {
    return this.#tasks.get(taskId);
  }

  /**
   * Store a task.
   * @param task - Task to store.
   */
  public set(task: A2ATask): void {
    this.#tasks.set(task.id, task);
  }

  /**
   * Number of tracked tasks.
   * @returns Count of stored tasks.
   */
  public get size(): number {
    return this.#tasks.size;
  }
}

function buildTaskStatus(state: string): A2ATaskStatus {
  return { state, timestamp: new Date().toISOString() };
}

function buildTextMessage(role: 'user' | 'agent', text: string, taskId: string): A2AMessage {
  return {
    messageId: `${taskId}-${role}`,
    role,
    parts: [{ kind: 'text', text }],
    taskId,
  };
}

function buildArtifact(text: string, taskId: string): A2AArtifact {
  return {
    artifactId: `${taskId}-artifact`,
    name: 'response',
    parts: [{ kind: 'text', text }],
    lastChunk: true,
  };
}

function buildTaskFromOrchestratorResult(userText: string, result: OrchestratorInvocationResult): A2ATask {
  const taskId = `a2a-task-${randomUUID().replaceAll('-', '')}`;
  const responseText = result.output;
  const wireState = 'completed';
  return {
    id: taskId,
    contextId: result.sessionId,
    status: buildTaskStatus(wireState),
    history: [buildTextMessage('user', userText, taskId), buildTextMessage('agent', responseText, taskId)],
    artifacts: [buildArtifact(responseText, taskId)],
    metadata: {
      tenantId: result.tenantId,
      profile: 'orchestrated',
      route: 'orchestrator',
      checkpoints: ['planner', 'dag_compiled', 'agents_executed', 'evaluated'],
      sources: [],
      contextStatus: result.status,
      modelProfile: 'orchestrated',
      modelProvider: 'orchestrator',
      modelName: 'langgraph',
    },
  };
}

/**
 * Extract the user's text from a `message/send` params envelope.
 *
 * Mirrors the Python pod's `_message_text`: reads `params.message.parts[0].text`.
 * @param parameters - Raw JSON-RPC params value.
 * @returns First text part, or an empty string if absent.
 */
function extractMessageText(parameters: unknown): string {
  if (parameters === null || typeof parameters !== 'object') {
    return '';
  }
  const parametersObject = parameters as Readonly<Record<string, unknown>>;
  const message = parametersObject['message'];
  if (message === null || typeof message !== 'object') {
    return '';
  }
  const messageObject = message as Readonly<Record<string, unknown>>;
  const parts = messageObject['parts'];
  if (!Array.isArray(parts) || parts.length === 0) {
    return '';
  }
  const firstPart = parts[0] as Readonly<Record<string, unknown>> | undefined;
  if (firstPart === undefined || typeof firstPart['text'] !== 'string') {
    return '';
  }
  return firstPart['text'];
}

/**
 * Safely read a string property from an unknown params object.
 * @param parameters - Raw JSON-RPC params value.
 * @param key - Property name to read.
 * @param fallback - Value returned when the property is absent or not a non-empty string.
 * @returns The string value, or `fallback`.
 */
function extractStringParameter(parameters: unknown, key: string, fallback: string): string {
  if (parameters === null || typeof parameters !== 'object') {
    return fallback;
  }
  const record = parameters as Readonly<Record<string, unknown>>;
  const value: unknown = Object.hasOwn(record, key) ? Reflect.get(record, key) : undefined;
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

/**
 * Dispatch options for {@link createOrchestratorDispatch}.
 * @public
 */
export interface OrchestratorDispatchOptions {
  readonly orchestrator: OrchestratorEntryPoint;
  readonly taskStore?: A2ATaskStore;
}

/**
 * Orchestrator dispatch result.
 *
 * `handled === true` means the request was consumed by the orchestrator
 * (the caller should return `result` as the JSON-RPC response).
 * `handled === false` means the method was not an orchestrator method
 * or had a `target_agent` — the caller should fall through to the
 * per-agent registry dispatch.
 * @public
 */
export type OrchestratorDispatchResult =
  | { readonly handled: true; readonly result: A2ATask }
  | { readonly handled: false };

/**
 * Create the orchestrator dispatch function.
 *
 * Returns a function that, given a JSON-RPC request, either:
 * - Handles `message/send` / `message/stream` via the orchestrator
 *   (when no `target_agent` is set) and returns `{ handled: true, result }`.
 * - Returns `{ handled: false }` so the caller falls through to the
 *   per-agent `agentRegistry.dispatch`.
 * @param options - Orchestrator and optional task store.
 * @returns Async dispatch function.
 * @public
 */
export function createOrchestratorDispatch(
  options: OrchestratorDispatchOptions,
): (request: ProtocolJsonRpcRequest) => Promise<OrchestratorDispatchResult> {
  const { orchestrator } = options;
  const taskStore = options.taskStore ?? new A2ATaskStore();

  return async (request: ProtocolJsonRpcRequest): Promise<OrchestratorDispatchResult> => {
    if (request.method !== 'message/send' && request.method !== 'message/stream') {
      return { handled: false };
    }

    const targetAgent = extractStringParameter(request.params, 'target_agent', '');
    if (targetAgent.length > 0) {
      return { handled: false };
    }

    const userText = extractMessageText(request.params);
    const sessionId = extractStringParameter(request.params, 'session_id', `a2a-${randomUUID().replaceAll('-', '')}`);
    const tenantId = extractStringParameter(request.params, 'tenant_id', 'tenant-a');

    const result = await orchestrator.invoke({ sessionId, userInput: userText, tenantId });
    const task = buildTaskFromOrchestratorResult(userText, result);
    taskStore.set(task);
    return { handled: true, result: task };
  };
}
