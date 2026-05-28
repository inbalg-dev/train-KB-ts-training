/**
 * A2A v0.3.x task & task-status wire shapes.
 * @public
 */
import { TASK_STATE_VALUES, type TaskStateValue } from '@protocols/a2a.js';
import { z } from 'zod';

import { ArtifactSchema } from './artifact.js';
import { MessageSchema } from './message.js';

const TaskStateSchema = z.custom<TaskStateValue>(
  (value) => typeof value === 'string' && TASK_STATE_VALUES.has(value as TaskStateValue),
  {
    message: 'Unknown A2A wire task state',
  },
);

/**
 * A2A `TaskStatus` shape — the latest state plus an optional message
 * (used to attach the HITL pause-record metadata) and a timestamp.
 * @public
 */
export const TaskStatusSchema = z.object({
  state: TaskStateSchema,
  message: MessageSchema.optional(),
  timestamp: z.string().min(1).optional(),
});

/** @public */
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

/**
 * A2A `Task` shape — the durable identity of a long-running agent run.
 *
 * `metadata` carries pod-defined keys (see
 * `schemas/a2aModels/metadataKeys.ts`).
 * @public
 */
export const TaskSchema = z.object({
  id: z.string().min(1),
  contextId: z.string().min(1).optional(),
  kind: z.literal('task').optional(),
  status: TaskStatusSchema,
  history: z.array(MessageSchema).optional(),
  artifacts: z.array(ArtifactSchema).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** @public */
export type Task = z.infer<typeof TaskSchema>;
