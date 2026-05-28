/**
 * A2A (Agent-to-Agent) JSON-RPC 2.0 envelope schemas, expressed in Zod.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.7 (A2A protocol).
 * The JSON Schema files in `schemas/` are the wire-format authority; this
 * module gives TypeScript callers a Zod equivalent so the same envelopes can
 * be validated server-side without dragging in a JSON-Schema validator.
 */
import { z } from 'zod';

const JSONRPC_VERSION = '2.0';

/**
 * Schema for a JSON-RPC 2.0 request id (string, integer, or null).
 * @public
 */
export const JsonRpcIdSchema = z.union([z.string(), z.number().int(), z.null()]);

/**
 * Schema for a JSON-RPC 2.0 request envelope.
 * @public
 */
export const JsonRpcRequestSchema = z.object({
  jsonrpc: z.literal(JSONRPC_VERSION),
  method: z.string().min(1),
  params: z.unknown().optional(),
  id: JsonRpcIdSchema.optional(),
});

/**
 * Schema for a JSON-RPC 2.0 success response.
 * @public
 */
export const JsonRpcSuccessResponseSchema = z.object({
  jsonrpc: z.literal(JSONRPC_VERSION),
  result: z.unknown(),
  id: JsonRpcIdSchema,
});

/**
 * Schema for a JSON-RPC 2.0 error envelope.
 * @public
 */
export const JsonRpcErrorEnvelopeSchema = z.object({
  code: z.number().int(),
  message: z.string().min(1),
  data: z.unknown().optional(),
});

/**
 * Schema for a JSON-RPC 2.0 error response.
 * @public
 */
export const JsonRpcErrorResponseSchema = z.object({
  jsonrpc: z.literal(JSONRPC_VERSION),
  error: JsonRpcErrorEnvelopeSchema,
  id: JsonRpcIdSchema,
});

/**
 * Schema for any JSON-RPC 2.0 response (success or error).
 * @public
 */
export const JsonRpcResponseSchema = z.union([JsonRpcSuccessResponseSchema, JsonRpcErrorResponseSchema]);

/**
 * Inferred TypeScript types for callers.
 * @public
 */
export type JsonRpcRequest = z.infer<typeof JsonRpcRequestSchema>;
/** @public */
export type JsonRpcSuccessResponse = z.infer<typeof JsonRpcSuccessResponseSchema>;
/** @public */
export type JsonRpcErrorResponse = z.infer<typeof JsonRpcErrorResponseSchema>;
/** @public */
export type JsonRpcResponse = z.infer<typeof JsonRpcResponseSchema>;
/** @public */
export type JsonRpcErrorEnvelope = z.infer<typeof JsonRpcErrorEnvelopeSchema>;

/**
 * Standard JSON-RPC 2.0 error code set, plus A2A reserved codes.
 * @public
 */
export const JSONRPC_ERROR_CODES = {
  PARSE_ERROR: -32_700,
  INVALID_REQUEST: -32_600,
  METHOD_NOT_FOUND: -32_601,
  INVALID_PARAMS: -32_602,
  INTERNAL_ERROR: -32_603,
  AUTH_REQUIRED: -32_001,
  FORBIDDEN: -32_002,
  RATE_LIMITED: -32_029,
} as const;

/**
 * Stable string-keyed literal of every JSON-RPC error code.
 * @public
 */
export type JsonRpcErrorCode = (typeof JSONRPC_ERROR_CODES)[keyof typeof JSONRPC_ERROR_CODES];
