/**
 * Zod schemas for the contract envelope (the ContractBundle as returned by
 * the loader). Per-contract schemas (e.g. Invocation.md's section structure)
 * live next to their consumers and land in P2..
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.2.
 */
import { z } from 'zod';

/**
 * Schema for a single contract file entry.
 * @public
 */
export const ContractFileEntrySchema = z.object({
  relativePath: z.string().min(1),
  contentSha256: z.string().regex(/^[\da-f]{64}$/u),
  markdown: z.string(),
});

/**
 * Schema for the full contract bundle.
 * @public
 */
export const ContractBundleSchema = z.object({
  bundleSha256: z.string().regex(/^[\da-f]{64}$/u),
  files: z.array(ContractFileEntrySchema).min(1),
});
