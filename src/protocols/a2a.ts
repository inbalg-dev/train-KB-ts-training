/**
 * A2A wire-protocol constants, task states, and JSON-RPC error codes.
 *
 * This module defines the **wire-format** A2A surface every pod-hosted
 * agent shares. Field names, enum values, and method names match the
 * Agent2Agent (A2A) specification v0.3.x verbatim.
 *
 * Agent-specific JSON-RPC methods (e.g. `hello/say`, `rca/start`) are
 * NOT hard-coded here. Each agent registers its own namespace at import
 * time via {@link registerExtension}. The {@link supportedMethods}
 * helper resolves the union lazily so per-agent registrations land
 * before any caller observes it.
 *
 * Wire-state spelling rules (per A2A spec):
 *
 * - Wire enum values use **kebab-case** (e.g. `"input-required"`).
 * - The terminal cancel state is spelled the American way: `"canceled"`.
 * - The internal durable FSM (`DurableTaskState` in `@runtime/fsm.js`)
 *   is allowed to carry richer states; it MUST project to one of these
 *   wire values when emitted on an A2A response (see
 *   `runtime/fsm.ts::wireStateFor`).
 * @public
 */

/**
 * A2A wire task states (kebab-case, American spelling).
 *
 * Spec reference: A2A v0.3.x `TaskState` enum, including the HITL pause
 * states `input-required` and `auth-required`.
 * @public
 */
export const TaskState = Object.freeze({
  Submitted: 'submitted',
  Working: 'working',
  InputRequired: 'input-required',
  AuthRequired: 'auth-required',
  Completed: 'completed',
  Canceled: 'canceled',
  Failed: 'failed',
  Rejected: 'rejected',
  Unknown: 'unknown',
} as const);

/**
 * A2A wire task state value (one of the strings in {@link TaskState}).
 * @public
 */
export type TaskStateValue = (typeof TaskState)[keyof typeof TaskState];

/**
 * Frozen set of every A2A wire task-state value.
 * @public
 */
export const TASK_STATE_VALUES: ReadonlySet<TaskStateValue> = Object.freeze(
  new Set<TaskStateValue>(Object.values(TaskState)),
);

/**
 * Terminal wire states; once a task is in any of these it cannot transition.
 * @public
 */
export const TERMINAL_TASK_STATES: ReadonlySet<TaskStateValue> = Object.freeze(
  new Set<TaskStateValue>([TaskState.Completed, TaskState.Canceled, TaskState.Failed, TaskState.Rejected]),
);

/**
 * States that explicitly accept `message/send` to resume a paused task.
 *
 * Used by the HITL contract checklist (`40-hitl-contracts.mdc`).
 * @public
 */
export const HITL_PAUSE_STATES: ReadonlySet<TaskStateValue> = Object.freeze(
  new Set<TaskStateValue>([TaskState.InputRequired, TaskState.AuthRequired]),
);

/**
 * The complete set of canonical A2A methods defined by the v0.3.x spec.
 *
 * Add new methods here only when the upstream A2A specification publishes
 * them. Vendor-specific or agent-specific methods register via
 * {@link registerExtension}.
 * @public
 */
export const CANONICAL_A2A_METHODS: ReadonlySet<string> = Object.freeze(
  new Set<string>([
    'message/send',
    'message/stream',
    'tasks/get',
    'tasks/cancel',
    'tasks/resubscribe',
    'tasks/pushNotificationConfig/set',
    'tasks/pushNotificationConfig/get',
    'tasks/pushNotificationConfig/list',
    'tasks/pushNotificationConfig/delete',
    'agent/getAuthenticatedExtendedCard',
  ]),
);

const REGISTERED_EXTENSIONS = new Set<string>();

/**
 * Register agent-owned JSON-RPC methods at import time.
 *
 * Each pod-hosted agent calls this once at import time with its own
 * method namespace. Methods registered here are accepted by
 * {@link validateMethod} alongside {@link CANONICAL_A2A_METHODS} and
 * appear in the snapshot returned by {@link supportedMethods}.
 * @param methods - Iterable of fully-qualified method names (e.g. `hello/say`).
 * @public
 */
export function registerExtension(methods: Iterable<string>): void {
  for (const method of methods) {
    REGISTERED_EXTENSIONS.add(method);
  }
}

/**
 * Return the registered extension methods (for test inspection).
 * @returns Frozen snapshot of registered agent-extension methods.
 * @public
 */
export function registeredExtensions(): ReadonlySet<string> {
  return Object.freeze(new Set<string>(REGISTERED_EXTENSIONS));
}

/**
 * Reset the extension registry. Intended for tests only.
 * @public
 */
export function resetExtensionRegistry(): void {
  REGISTERED_EXTENSIONS.clear();
}

/**
 * Return canonical A2A methods unioned with all registered extensions.
 *
 * Resolves on every call so per-agent registrations performed after
 * module import are observable.
 * @returns Frozen snapshot of every method this pod accepts.
 * @public
 */
export function supportedMethods(): ReadonlySet<string> {
  const merged = new Set<string>(CANONICAL_A2A_METHODS);
  for (const method of REGISTERED_EXTENSIONS) {
    merged.add(method);
  }
  return Object.freeze(merged);
}

/**
 * Return whether a JSON-RPC method is supported.
 *
 * Use this in JSON-RPC dispatchers to detect `-32601` (method not
 * found) before any further parameter parsing. The check honours both
 * canonical A2A methods and any extensions registered via
 * {@link registerExtension}.
 * @param method - JSON-RPC method name.
 * @returns `true` when the method is canonical or registered.
 * @public
 */
export function validateMethod(method: string): boolean {
  return CANONICAL_A2A_METHODS.has(method) || REGISTERED_EXTENSIONS.has(method);
}

/**
 * A2A JSON-RPC error codes.
 *
 * Mixes JSON-RPC 2.0 reserved codes (`-32700` … `-32603`) with the
 * A2A-specific codes documented in the a2a-python SDK and community
 * references. The numeric values are the canonical wire form.
 * @public
 */
export const A2AErrorCode = Object.freeze({
  ParseError: -32_700,
  InvalidRequest: -32_600,
  MethodNotFound: -32_601,
  InvalidParams: -32_602,
  InternalError: -32_603,

  TaskNotFound: -32_001,
  TaskNotCancelable: -32_002,
  PushNotificationNotSupported: -32_003,
  UnsupportedOperation: -32_004,
  ContentTypeNotSupported: -32_005,
  InvalidAgentResponse: -32_006,
  AuthenticatedExtendedCardNotConfigured: -32_007,
  ContextNotFound: -32_008,
  MessageValidationError: -32_009,
  TimeoutError: -32_010,
  InsufficientCredentials: -32_011,
} as const);

/**
 * A2A JSON-RPC error code (one of the numbers in {@link A2AErrorCode}).
 * @public
 */
export type A2AErrorCodeValue = (typeof A2AErrorCode)[keyof typeof A2AErrorCode];

/**
 * Human-readable default messages for {@link A2AErrorCode} values.
 *
 * Useful in dispatchers that want a one-liner wire message before
 * adding contextual `data`.
 * @public
 */
export const A2A_ERROR_MESSAGES: Readonly<Record<A2AErrorCodeValue, string>> = Object.freeze({
  [-32_700]: 'Parse error',
  [-32_600]: 'Invalid Request',
  [-32_601]: 'Method not found',
  [-32_602]: 'Invalid params',
  [-32_603]: 'Internal error',
  [-32_001]: 'Task not found',
  [-32_002]: 'Task not cancelable',
  [-32_003]: 'Push notification not supported',
  [-32_004]: 'Unsupported operation',
  [-32_005]: 'Content type not supported',
  [-32_006]: 'Invalid agent response',
  [-32_007]: 'Authenticated extended card not configured',
  [-32_008]: 'Context not found',
  [-32_009]: 'Message validation error',
  [-32_010]: 'Timeout',
  [-32_011]: 'Insufficient credentials',
});
