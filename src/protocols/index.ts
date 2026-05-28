/**
 * Protocols barrel — A2A, MCP, REST envelope helpers.
 *
 * The wire-format A2A surface (canonical methods, task states, error
 * codes, extension registry) is defined in `./a2a.js` and re-exported
 * here so existing callers keep working. New callers SHOULD import
 * directly from `@protocols/a2a.js` for the wire surface and from
 * `@schemas/a2aModels` for the wire shapes.
 * @public
 */
import { CANONICAL_A2A_METHODS } from './a2a.js';

export {
  A2A_ERROR_MESSAGES,
  A2AErrorCode,
  CANONICAL_A2A_METHODS,
  HITL_PAUSE_STATES,
  TASK_STATE_VALUES,
  TaskState,
  TERMINAL_TASK_STATES,
  registerExtension,
  registeredExtensions,
  resetExtensionRegistry,
  supportedMethods,
  validateMethod,
} from './a2a.js';
export type { A2AErrorCodeValue, TaskStateValue } from './a2a.js';

/**
 * JSON-RPC request id.
 * @public
 */
export type JsonRpcId = string | number | null;

/**
 * JSON-RPC request envelope.
 * @public
 */
export interface ProtocolJsonRpcRequest {
  readonly id?: JsonRpcId;
  readonly jsonrpc: '2.0';
  readonly method: string;
  readonly params?: unknown;
}

/**
 * JSON-RPC success response envelope.
 * @public
 */
export interface ProtocolJsonRpcSuccess {
  readonly id: JsonRpcId;
  readonly jsonrpc: '2.0';
  readonly result: unknown;
}

/**
 * JSON-RPC error object.
 * @public
 */
export interface ProtocolJsonRpcError {
  readonly code: number;
  readonly data?: unknown;
  readonly message: string;
}

/**
 * JSON-RPC error response envelope.
 * @public
 */
export interface ProtocolJsonRpcFailure {
  readonly error: ProtocolJsonRpcError;
  readonly id: JsonRpcId;
  readonly jsonrpc: '2.0';
}

/**
 * Byte-stable A2A method registry.
 *
 * Snapshot of {@link CANONICAL_A2A_METHODS} as a sorted array, kept for
 * fixture / golden-test compatibility. New code SHOULD use the
 * `supportedMethods()` function from `@protocols/a2a.js` (which folds
 * in agent extensions) or the underlying set directly.
 * @public
 */
export const A2A_METHODS: readonly string[] = Object.freeze([...CANONICAL_A2A_METHODS].toSorted());

/**
 * MCP tool descriptor.
 * @public
 */
export interface McpToolDescriptor {
  readonly description: string;
  readonly name: string;
}

/**
 * Byte-stable MCP tool registry.
 * @public
 */
export const MCP_TOOLS = Object.freeze([
  {
    description: 'Start an RCA codefix workflow',
    name: 'rca_codefix_start',
  },
  {
    description: 'Read RCA codefix workflow status',
    name: 'rca_codefix_status',
  },
  {
    description: 'Fetch RCA codefix artifacts',
    name: 'rca_codefix_artifacts',
  },
  {
    description: 'Approve RCA codefix pull request proposal',
    name: 'rca_codefix_approve_pr',
  },
] as const satisfies readonly McpToolDescriptor[]);

/**
 * Creates a JSON-RPC request envelope.
 * @param method - JSON-RPC method name.
 * @param parameters - Method parameters.
 * @param id - Request identifier.
 * @returns Request envelope.
 */
export function createJsonRpcRequest(method: string, parameters: unknown, id?: JsonRpcId): ProtocolJsonRpcRequest {
  return id === undefined
    ? { jsonrpc: '2.0', method, params: parameters }
    : { id, jsonrpc: '2.0', method, params: parameters };
}

/**
 * Creates a JSON-RPC success response.
 * @param result - Response payload.
 * @param id - Request identifier.
 * @returns Success envelope.
 */
export function createJsonRpcSuccess(result: unknown, id: JsonRpcId): ProtocolJsonRpcSuccess {
  return { id, jsonrpc: '2.0', result };
}

/**
 * Creates a JSON-RPC error response.
 * @param error - JSON-RPC error payload.
 * @param id - Request identifier.
 * @returns Error envelope.
 */
export function createJsonRpcError(error: ProtocolJsonRpcError, id: JsonRpcId): ProtocolJsonRpcFailure {
  return { error, id, jsonrpc: '2.0' };
}

/**
 * Stable JSON serializer used by protocol fixture checks.
 * @param value - Serializable value.
 * @returns Stable JSON bytes as a string.
 */
export function stableProtocolJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableProtocolJson(item)).join(',')}]`;
  }

  const object = value as Readonly<Record<string, unknown>>;
  return `{${Object.keys(object)
    .toSorted()
    .map((key) => {
      // eslint-disable-next-line security/detect-object-injection -- Keys are enumerated from the same object being serialized.
      const serialized = stableProtocolJson(object[key]);

      return `${JSON.stringify(key)}:${serialized}`;
    })
    .join(',')}}`;
}
