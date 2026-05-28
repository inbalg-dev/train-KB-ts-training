/**
 * Schemas layer barrel — wire-format Zod helpers.
 *
 * The A2A v0.3.x wire-shape Zod models (AgentCard, Message, Part,
 * Task, Artifact, PushNotification, streaming events, errors) live
 * under `a2aModels/` and are re-exported here so callers can reach
 * the full surface from a single `@schemas/index.js` import.
 *
 * The legacy JSON-RPC envelope helpers in `./a2a.js` are kept for
 * backwards compatibility; new code SHOULD use the wire-shape models
 * from `a2aModels/`.
 * @public
 */
export {
  JSONRPC_ERROR_CODES,
  JsonRpcErrorEnvelopeSchema,
  JsonRpcErrorResponseSchema,
  JsonRpcIdSchema,
  JsonRpcRequestSchema,
  JsonRpcResponseSchema,
  JsonRpcSuccessResponseSchema,
} from './a2a.js';
export type {
  JsonRpcErrorCode,
  JsonRpcErrorEnvelope,
  JsonRpcErrorResponse,
  JsonRpcRequest,
  JsonRpcResponse,
  JsonRpcSuccessResponse,
} from './a2a.js';

export * from './a2aModels/index.js';
