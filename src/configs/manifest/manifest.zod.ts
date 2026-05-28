/**
 * Zod schemas for the manifest envelope (the ConfigBundle as returned by the
 * service). Per-file Zod schemas (e.g. `agent-card.yaml`'s shape) live next
 * to the consumer (e.g. `@application/agent-card`).
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.1.
 */
import { z } from 'zod';

/**
 * Schema for a single manifest file entry.
 * @public
 */
export const ConfigFileEntrySchema = z.object({
  relativePath: z.string().min(1),
  contentSha256: z.string().regex(/^[\da-f]{64}$/u),
  content: z.unknown(),
});

/**
 * Schema for the full manifest bundle.
 * @public
 */
export const ConfigBundleSchema = z.object({
  bundleSha256: z.string().regex(/^[\da-f]{64}$/u),
  files: z.array(ConfigFileEntrySchema).min(1),
});
