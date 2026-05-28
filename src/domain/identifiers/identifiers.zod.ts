/**
 * Zod schemas for branded identifiers. Uses `.brand()` so callers can
 * `IdentifiersZod.TaskId.parse(unknown)` and get back a typed `TaskId`.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §11.4. Format is the
 * canonical UUIDv4 string (36 chars, lowercased, no surrounding whitespace).
 */
import { z } from 'zod';

const Uuid = z
  .string()
  .min(1)
  .regex(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u, {
    error: 'Identifier must be a lowercase UUIDv4 string',
  });

/**
 * Tenant identifier schema.
 * @public
 */
export const TenantIdSchema = Uuid.brand<'TenantId'>();

/**
 * Task identifier schema.
 * @public
 */
export const TaskIdSchema = Uuid.brand<'TaskId'>();

/**
 * Artifact identifier schema.
 * @public
 */
export const ArtifactIdSchema = Uuid.brand<'ArtifactId'>();

/**
 * Run identifier schema.
 * @public
 */
export const RunIdSchema = Uuid.brand<'RunId'>();

/**
 * Tool identifier schema.
 * @public
 */
export const ToolIdSchema = Uuid.brand<'ToolId'>();

/**
 * Principal identifier schema.
 * @public
 */
export const PrincipalIdSchema = Uuid.brand<'PrincipalId'>();
