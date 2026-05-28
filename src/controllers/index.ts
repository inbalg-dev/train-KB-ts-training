/**
 * Controllers barrel — HTTP/MCP request handlers.
 * @public
 */
export { createOrchestratorDispatch, A2ATaskStore } from './orchestratorDispatch.js';
export type {
  A2ATask,
  A2ATaskStatus,
  A2AMessage,
  A2AMessagePart,
  A2AArtifact,
  OrchestratorDispatchOptions,
  OrchestratorDispatchResult,
} from './orchestratorDispatch.js';
import { A2A_METHODS, MCP_TOOLS, createJsonRpcError, createJsonRpcSuccess } from '@protocols/index.js';
import type {
  JsonRpcId,
  ProtocolJsonRpcFailure,
  ProtocolJsonRpcRequest,
  ProtocolJsonRpcSuccess,
} from '@protocols/index.js';

/* eslint-disable unicorn/no-null -- JSON-RPC 2.0 requires null ids for invalid request/error envelopes. */

/**
 * Controller dispatcher.
 * @public
 */
export type JsonRpcDispatch = (request: ProtocolJsonRpcRequest) => Promise<unknown>;

/**
 * JSON-RPC handler options.
 * @public
 */
export interface JsonRpcControllerOptions {
  readonly dispatch: JsonRpcDispatch;
  readonly maxBatchSize?: number;
  readonly maxDepth?: number;
}

/**
 * JSON-RPC handler result.
 * @public
 */
export type JsonRpcControllerResponse =
  | ProtocolJsonRpcSuccess
  | ProtocolJsonRpcFailure
  | readonly (ProtocolJsonRpcSuccess | ProtocolJsonRpcFailure)[];

/**
 * JSON-RPC handler.
 * @public
 */
export type JsonRpcControllerHandler = (body: unknown) => Promise<JsonRpcControllerResponse>;

/**
 * Creates the HTTP A2A JSON-RPC handler.
 * @param options - Handler options.
 * @returns JSON-RPC handler.
 */
export function createA2AJsonRpcHandler(options: JsonRpcControllerOptions): JsonRpcControllerHandler {
  return createRegistryHandler(new Set(A2A_METHODS), options);
}

/**
 * Creates an A2A JSON-RPC handler that also accepts agent extension methods.
 *
 * Mirrors the Python `protocols.a2a.register_extension` mechanism: the
 * canonical {@link A2A_METHODS} stay reserved for spec-defined verbs and
 * any per-agent namespace (e.g. `hello/say`, `rca/start`) is folded in
 * via the `extensionMethods` argument.
 * @param extensionMethods - Per-agent JSON-RPC method names to accept.
 * @param options - Handler options.
 * @returns JSON-RPC handler covering canonical + extension methods.
 * @public
 */
export function createA2AJsonRpcHandlerWithExtensions(
  extensionMethods: ReadonlySet<string>,
  options: JsonRpcControllerOptions,
): JsonRpcControllerHandler {
  const allowed = new Set<string>(A2A_METHODS);
  for (const method of extensionMethods) {
    allowed.add(method);
  }
  return createRegistryHandler(allowed, options);
}

/**
 * Creates the MCP JSON-RPC handler.
 * @param options - Handler options.
 * @returns JSON-RPC handler.
 */
export function createMcpJsonRpcHandler(options: JsonRpcControllerOptions): JsonRpcControllerHandler {
  return createRegistryHandler(new Set(MCP_TOOLS.map((tool) => tool.name)), options);
}

function createRegistryHandler(
  allowedMethods: ReadonlySet<string>,
  options: JsonRpcControllerOptions,
): JsonRpcControllerHandler {
  return async (body: unknown): Promise<JsonRpcControllerResponse> => {
    const maxDepth = options.maxDepth ?? 16;

    if (jsonDepth(body) > maxDepth) {
      return createJsonRpcError({ code: -32_600, message: 'Request too deep' }, extractId(body));
    }

    if (Array.isArray(body)) {
      const maxBatchSize = options.maxBatchSize ?? 50;

      if (body.length > maxBatchSize) {
        return createJsonRpcError({ code: -32_600, message: 'Batch too large' }, null);
      }

      return Promise.all(body.map((item) => handleSingleRequest(item, allowedMethods, options.dispatch)));
    }

    return handleSingleRequest(body, allowedMethods, options.dispatch);
  };
}

async function handleSingleRequest(
  body: unknown,
  allowedMethods: ReadonlySet<string>,
  dispatch: JsonRpcDispatch,
): Promise<ProtocolJsonRpcSuccess | ProtocolJsonRpcFailure> {
  const request = parseJsonRpcRequest(body);

  if (request === undefined) {
    return createJsonRpcError({ code: -32_600, message: 'Invalid Request' }, extractId(body));
  }

  if (!allowedMethods.has(request.method)) {
    return createJsonRpcError({ code: -32_601, message: 'Method not found' }, request.id ?? null);
  }

  try {
    return createJsonRpcSuccess(await dispatch(request), request.id ?? null);
  } catch (error) {
    return createJsonRpcError(
      {
        code: -32_603,
        message: error instanceof Error ? error.message : 'Internal error',
      },
      request.id ?? null,
    );
  }
}

function jsonDepth(value: unknown): number {
  if (value === null || typeof value !== 'object') {
    return 0;
  }

  if (Array.isArray(value)) {
    return 1 + Math.max(0, ...value.map((item) => jsonDepth(item)));
  }

  return 1 + Math.max(0, ...Object.values(value).map((item) => jsonDepth(item)));
}

function parseJsonRpcRequest(value: unknown): ProtocolJsonRpcRequest | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  const candidate = value as Readonly<Record<string, unknown>>;

  if (candidate['jsonrpc'] !== '2.0' || typeof candidate['method'] !== 'string') {
    return undefined;
  }

  const id = isJsonRpcId(candidate['id']) ? candidate['id'] : undefined;
  const base =
    id === undefined
      ? { jsonrpc: '2.0' as const, method: candidate['method'] }
      : { id, jsonrpc: '2.0' as const, method: candidate['method'] };

  return 'params' in candidate ? { ...base, params: candidate['params'] } : base;
}

function extractId(value: unknown): JsonRpcId {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Readonly<Record<string, unknown>>;

  return isJsonRpcId(candidate['id']) ? candidate['id'] : null;
}

function isJsonRpcId(value: unknown): value is JsonRpcId {
  return typeof value === 'string' || typeof value === 'number' || value === null;
}
