/**
 * A2A v0.3.x message wire shape.
 * @public
 */
import { z } from 'zod';

import { PartSchema } from './parts.js';

/**
 * A2A message role.
 * @public
 */
export const MessageRoleSchema = z.enum(['user', 'agent']);

/** @public */
export type MessageRole = z.infer<typeof MessageRoleSchema>;

/**
 * A2A message envelope.
 * @public
 */
export const MessageSchema = z.object({
  role: MessageRoleSchema,
  parts: z.array(PartSchema).min(1),
  messageId: z.string().min(1),
  taskId: z.string().min(1).optional(),
  contextId: z.string().min(1).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  extensions: z.array(z.string()).optional(),
});

/** @public */
export type Message = z.infer<typeof MessageSchema>;
