/**
 * A2A v0.3.x artifact wire shape.
 * @public
 */
import { z } from 'zod';

import { PartSchema } from './parts.js';

/**
 * A2A artifact (a named bundle of parts produced by an agent run).
 * @public
 */
export const ArtifactSchema = z.object({
  artifactId: z.string().min(1),
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  parts: z.array(PartSchema).min(1),
  lastChunk: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** @public */
export type Artifact = z.infer<typeof ArtifactSchema>;
