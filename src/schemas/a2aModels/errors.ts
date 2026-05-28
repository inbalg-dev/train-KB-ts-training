/**
 * A2A v0.3.x error envelope wire shapes.
 *
 * The wire JSON-RPC error envelope is `{ code, message, data? }`. This
 * module gives a Zod schema for that shape plus a typed `data` payload
 * for HITL-specific rejection codes (`-32009`, `-32010`, `-32011`).
 * @public
 */
import { z } from 'zod';

/**
 * JSON-RPC error envelope.
 * @public
 */
export const A2AErrorEnvelopeSchema = z.object({
  code: z.number().int(),
  message: z.string().min(1),
  data: z.unknown().optional(),
});

/** @public */
export type A2AErrorEnvelope = z.infer<typeof A2AErrorEnvelopeSchema>;

/**
 * Detail payload for `MESSAGE_VALIDATION_ERROR (-32009)`.
 * @public
 */
export const MessageValidationDetailSchema = z.object({
  field: z.string().optional(),
  expectedVersion: z.number().int().nonnegative().optional(),
  observedVersion: z.number().int().nonnegative().optional(),
  hint: z.string().optional(),
});

/** @public */
export type MessageValidationDetail = z.infer<typeof MessageValidationDetailSchema>;

/**
 * Detail payload for `TIMEOUT_ERROR (-32010)`.
 * @public
 */
export const TimeoutDetailSchema = z.object({
  timeoutSeconds: z.number().int().positive().optional(),
  taskId: z.string().min(1).optional(),
  state: z.string().optional(),
});

/** @public */
export type TimeoutDetail = z.infer<typeof TimeoutDetailSchema>;

/**
 * Detail payload for `INSUFFICIENT_CREDENTIALS (-32011)`.
 * @public
 */
export const InsufficientCredentialsDetailSchema = z.object({
  requiredScopes: z.array(z.string()).optional(),
  observedScopes: z.array(z.string()).optional(),
});

/** @public */
export type InsufficientCredentialsDetail = z.infer<typeof InsufficientCredentialsDetailSchema>;
