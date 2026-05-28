/**
 * A2A v0.3.x streaming-event wire shapes.
 *
 * `message/stream` and `tasks/resubscribe` deliver an SSE / chunked
 * stream of these envelopes. The terminal event MUST carry
 * `final: true` so re-connecting clients know when the stream closed
 * cleanly.
 * @public
 */
import { z } from 'zod';

import { ArtifactSchema } from './artifact.js';
import { MessageSchema } from './message.js';
import { TaskStatusSchema } from './task.js';

/**
 * Status update event emitted as a task's status changes.
 * @public
 */
export const TaskStatusUpdateEventSchema = z.object({
  kind: z.literal('status-update'),
  taskId: z.string().min(1),
  contextId: z.string().min(1).optional(),
  status: TaskStatusSchema,
  final: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** @public */
export type TaskStatusUpdateEvent = z.infer<typeof TaskStatusUpdateEventSchema>;

/**
 * Artifact update event emitted as a new artifact (or chunk) lands.
 * @public
 */
export const TaskArtifactUpdateEventSchema = z.object({
  kind: z.literal('artifact-update'),
  taskId: z.string().min(1),
  contextId: z.string().min(1).optional(),
  artifact: ArtifactSchema,
  append: z.boolean().optional(),
  lastChunk: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** @public */
export type TaskArtifactUpdateEvent = z.infer<typeof TaskArtifactUpdateEventSchema>;

/**
 * Stand-alone agent message event (used by AOS-style guardrail
 * intermediaries).
 * @public
 */
export const StreamMessageEventSchema = z.object({
  kind: z.literal('message'),
  taskId: z.string().min(1).optional(),
  contextId: z.string().min(1).optional(),
  message: MessageSchema,
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** @public */
export type StreamMessageEvent = z.infer<typeof StreamMessageEventSchema>;

/**
 * Discriminated union of every A2A streaming event.
 * @public
 */
export const StreamEventSchema = z.discriminatedUnion('kind', [
  TaskStatusUpdateEventSchema,
  TaskArtifactUpdateEventSchema,
  StreamMessageEventSchema,
]);

/** @public */
export type StreamEvent = z.infer<typeof StreamEventSchema>;
