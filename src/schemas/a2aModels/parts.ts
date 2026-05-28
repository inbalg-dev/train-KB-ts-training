/**
 * A2A v0.3.x message-part wire shapes.
 *
 * Every `Message.parts[]` entry is one of three discriminated `kind`
 * variants:
 *
 * - `text` — plain UTF-8 text payload (the most common shape).
 * - `data` — opaque structured JSON value (used for tool calls,
 *   guardrail events, etc.; the `mimeType` in `metadata` tells the
 *   recipient how to interpret it).
 * - `file` — a referenced or inline file (URI vs base64 bytes).
 * @public
 */
import { z } from 'zod';

const PartMetadataSchema = z.record(z.string(), z.unknown()).optional();

/**
 * Plain-text part.
 * @public
 */
export const TextPartSchema = z.object({
  kind: z.literal('text'),
  text: z.string(),
  metadata: PartMetadataSchema,
});

/** @public */
export type TextPart = z.infer<typeof TextPartSchema>;

/**
 * Structured-data part. The `mimeType` (in `metadata`) tells consumers
 * how to interpret `data`.
 * @public
 */
export const DataPartSchema = z.object({
  kind: z.literal('data'),
  data: z.unknown(),
  metadata: PartMetadataSchema,
});

/** @public */
export type DataPart = z.infer<typeof DataPartSchema>;

/**
 * File reference (URI form).
 * @public
 */
export const FileWithUriSchema = z.object({
  uri: z.string().min(1),
  mimeType: z.string().min(1).optional(),
  name: z.string().optional(),
});

/** @public */
export type FileWithUri = z.infer<typeof FileWithUriSchema>;

/**
 * Inline file (base64 bytes).
 * @public
 */
export const FileWithBytesSchema = z.object({
  bytes: z.string().min(1),
  mimeType: z.string().min(1).optional(),
  name: z.string().optional(),
});

/** @public */
export type FileWithBytes = z.infer<typeof FileWithBytesSchema>;

/**
 * File part. Either a URI reference OR inline bytes — never both.
 * @public
 */
export const FilePartSchema = z.object({
  kind: z.literal('file'),
  file: z.union([FileWithUriSchema, FileWithBytesSchema]),
  metadata: PartMetadataSchema,
});

/** @public */
export type FilePart = z.infer<typeof FilePartSchema>;

/**
 * Discriminated union of every A2A message part.
 * @public
 */
export const PartSchema = z.discriminatedUnion('kind', [TextPartSchema, DataPartSchema, FilePartSchema]);

/** @public */
export type Part = z.infer<typeof PartSchema>;
