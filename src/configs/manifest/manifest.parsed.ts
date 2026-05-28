/**
 * Per-file Zod schemas + a `parseConfigBundle` helper that turns a raw
 * {@link ConfigBundle} into a strongly-typed view the runtime can read
 * directly without each consumer re-parsing `unknown`.
 *
 * Source-of-truth: implementation_andrules.md §4.1. The shapes mirror
 * the YAML files in `config/` one-for-one. Any additive change to a
 * YAML file must land here first; missing-but-optional fields stay
 * optional so the loader does not break older deployments.
 *
 * Wired-in callers:
 *
 * - `src/server.ts` — uses `parsed.agentCard`, `parsed.auth`,
 *   `parsed.observability` to drive the runtime composition root.
 * - `src/agents/index.ts` — uses `parsed.guardrails` to construct
 *   the `LayeredGuardrailChain`.
 *
 * Schemas are **lenient by default** (use `.passthrough()` and
 * `.optional()` liberally) so adding YAML fields ahead of TS code
 * never breaks the loader. Strictness is added per-field when a
 * consumer starts reading the field.
 * @public
 */
import { z } from 'zod';

import { ManifestInvalidContentError } from './manifest.errors.js';
import type { ConfigBundle } from './manifest.types.js';

/* ------------------------------------------------------------------ *
 * agent-card.yaml                                                    *
 * ------------------------------------------------------------------ */

/**
 * Schema for `config/agent-card.yaml`.
 * @public
 */
export const AgentCardManifestSchema = z.looseObject({
  agent: z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    version: z.string().min(1),
    description: z.string().optional(),
  }),
  provider: z
    .looseObject({
      name: z.string().min(1),
      homepage: z.url().optional(),
    })
    .optional(),
  authentication: z
    .looseObject({
      type: z.string().min(1),
    })
    .optional(),
  defaultInputModes: z.array(z.string().min(1)).optional(),
  defaultOutputModes: z.array(z.string().min(1)).optional(),
  skills: z.array(z.unknown()).optional(),
});

/**
 * Parsed `agent-card.yaml`.
 * @public
 */
export type AgentCardManifest = z.infer<typeof AgentCardManifestSchema>;

/* ------------------------------------------------------------------ *
 * auth.yaml                                                          *
 * ------------------------------------------------------------------ */

/**
 * Schema for `config/auth.yaml`.
 * @public
 */
export const AuthManifestSchema = z.looseObject({
  provider: z.string().min(1),
  issuer: z.string().min(1),
  audience: z.string().min(1),
  jwksUri: z.string().min(1).optional(),
  clockSkewSec: z.number().int().nonnegative().optional(),
});

/**
 * Parsed `auth.yaml`.
 * @public
 */
export type AuthManifest = z.infer<typeof AuthManifestSchema>;

/* ------------------------------------------------------------------ *
 * guardrails.yaml                                                    *
 * ------------------------------------------------------------------ */

/**
 * Schema for one guardrail entry in the chain.
 * @public
 */
export const GuardrailEntrySchema = z.looseObject({
  id: z.string().min(1),
  enabled: z.boolean(),
});

/**
 * Schema for `config/guardrails.yaml`.
 * @public
 */
export const GuardrailsManifestSchema = z.looseObject({
  chain: z.array(GuardrailEntrySchema),
  blastRadiusCap: z
    .looseObject({
      maxAffectedHosts: z.number().int().nonnegative().optional(),
      maxBytesAffected: z.number().int().nonnegative().optional(),
    })
    .optional(),
});

/**
 * Parsed `guardrails.yaml`.
 * @public
 */
export type GuardrailsManifest = z.infer<typeof GuardrailsManifestSchema>;

/* ------------------------------------------------------------------ *
 * memory.yaml                                                        *
 * ------------------------------------------------------------------ */

/**
 * Schema for `config/memory.yaml`.
 * @public
 */
export const MemoryManifestSchema = z.looseObject({
  tiers: z.record(z.string(), z.unknown()),
});

/**
 * Parsed `memory.yaml`.
 * @public
 */
export type MemoryManifest = z.infer<typeof MemoryManifestSchema>;

/* ------------------------------------------------------------------ *
 * observability.yaml                                                 *
 * ------------------------------------------------------------------ */

/**
 * Schema for `config/observability.yaml`.
 * @public
 */
export const ObservabilityManifestSchema = z.looseObject({
  otel: z
    .looseObject({
      enabled: z.boolean(),
      serviceName: z.string().min(1).optional(),
      exporter: z.enum(['console', 'otlp']).optional(),
    })
    .optional(),
  logger: z
    .looseObject({
      level: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']),
      redactPii: z.boolean().optional(),
    })
    .optional(),
});

/**
 * Parsed `observability.yaml`.
 * @public
 */
export type ObservabilityManifest = z.infer<typeof ObservabilityManifestSchema>;

/* ------------------------------------------------------------------ *
 * rate-limits.yaml                                                   *
 * ------------------------------------------------------------------ */

/**
 * Schema for `config/rate-limits.yaml`.
 * @public
 */
export const RateLimitsManifestSchema = z.looseObject({
  defaults: z.looseObject({
    capacity: z.number().int().positive(),
    refillPerSecond: z.number().nonnegative(),
  }),
  buckets: z.array(z.unknown()).optional(),
});

/**
 * Parsed `rate-limits.yaml`.
 * @public
 */
export type RateLimitsManifest = z.infer<typeof RateLimitsManifestSchema>;

/* ------------------------------------------------------------------ *
 * sandbox.yaml                                                       *
 * ------------------------------------------------------------------ */

/**
 * Schema for `config/sandbox.yaml`.
 * @public
 */
export const SandboxManifestSchema = z.looseObject({
  defaultBackend: z.string().min(1),
  backends: z.record(z.string(), z.unknown()),
});

/**
 * Parsed `sandbox.yaml`.
 * @public
 */
export type SandboxManifest = z.infer<typeof SandboxManifestSchema>;

/* ------------------------------------------------------------------ *
 * tasks.yaml                                                         *
 * ------------------------------------------------------------------ */

/**
 * Schema for `config/tasks.yaml`.
 * @public
 */
export const TasksManifestSchema = z.looseObject({
  defaults: z.looseObject({
    maxAttempts: z.number().int().positive(),
    retryBackoffMs: z.number().int().nonnegative(),
    ttlSec: z.number().int().positive(),
  }),
});

/**
 * Parsed `tasks.yaml`.
 * @public
 */
export type TasksManifest = z.infer<typeof TasksManifestSchema>;

/* ------------------------------------------------------------------ *
 * tools.yaml                                                         *
 * ------------------------------------------------------------------ */

/**
 * Schema for `config/tools.yaml`.
 * @public
 */
export const ToolsManifestSchema = z.looseObject({
  tools: z.array(z.unknown()),
});

/**
 * Parsed `tools.yaml`.
 * @public
 */
export type ToolsManifest = z.infer<typeof ToolsManifestSchema>;

/* ------------------------------------------------------------------ *
 * Aggregate parsed view                                              *
 * ------------------------------------------------------------------ */

/**
 * Strongly-typed view of every required manifest file.
 * @public
 */
export interface ParsedConfigBundle {
  readonly agentCard: AgentCardManifest;
  readonly auth: AuthManifest;
  readonly guardrails: GuardrailsManifest;
  readonly memory: MemoryManifest;
  readonly observability: ObservabilityManifest;
  readonly rateLimits: RateLimitsManifest;
  readonly sandbox: SandboxManifest;
  readonly tasks: TasksManifest;
  readonly tools: ToolsManifest;
}

/**
 * Maps a manifest filename to the schema that validates its content.
 *
 * `models.yaml` is intentionally absent: it is parsed by the LLM
 * provider adapter (`@adapters/llmProvider/config.ts`) which owns
 * the richer per-provider validation and is wired directly into the
 * factory. The manifest loader still hashes `models.yaml` for the
 * bundle SHA — but the typed view is owned by the adapter.
 */
const MANIFEST_FILE_SCHEMAS = Object.freeze({
  'agent-card.yaml': AgentCardManifestSchema,
  'auth.yaml': AuthManifestSchema,
  'guardrails.yaml': GuardrailsManifestSchema,
  'memory.yaml': MemoryManifestSchema,
  'observability.yaml': ObservabilityManifestSchema,
  'rate-limits.yaml': RateLimitsManifestSchema,
  'sandbox.yaml': SandboxManifestSchema,
  'tasks.yaml': TasksManifestSchema,
  'tools.yaml': ToolsManifestSchema,
} as const);

type ManifestFileWithSchema = keyof typeof MANIFEST_FILE_SCHEMAS;

const FILE_TO_KEY: Readonly<Record<ManifestFileWithSchema, keyof ParsedConfigBundle>> = Object.freeze({
  'agent-card.yaml': 'agentCard',
  'auth.yaml': 'auth',
  'guardrails.yaml': 'guardrails',
  'memory.yaml': 'memory',
  'observability.yaml': 'observability',
  'rate-limits.yaml': 'rateLimits',
  'sandbox.yaml': 'sandbox',
  'tasks.yaml': 'tasks',
  'tools.yaml': 'tools',
});

/**
 * Validates each file in a {@link ConfigBundle} against its per-file
 * Zod schema and returns a typed view the runtime can pass around.
 *
 * `models.yaml` is left untyped here on purpose; its consumer
 * (`@adapters/llmProvider`) owns the richer schema.
 * @param bundle - Frozen, content-addressed config bundle.
 * @returns Frozen, strongly-typed parsed view.
 * @throws {@link ManifestInvalidContentError} When any file fails its
 *   per-file schema validation.
 */
export function parseConfigBundle(bundle: ConfigBundle): ParsedConfigBundle {
  const byPath = new Map(bundle.files.map((entry) => [entry.relativePath, entry]));
  const parsed: Partial<Record<keyof ParsedConfigBundle, unknown>> = {};

  for (const [filename, schema] of Object.entries(MANIFEST_FILE_SCHEMAS) as readonly [
    ManifestFileWithSchema,
    z.ZodType,
  ][]) {
    const entry = byPath.get(filename);
    if (entry === undefined) {
      throw new ManifestInvalidContentError(filename, 'file missing from bundle');
    }
    const result = schema.safeParse(entry.content);
    if (!result.success) {
      throw new ManifestInvalidContentError(filename, result.error.message);
    }
    // eslint-disable-next-line security/detect-object-injection -- key comes from a fixed allow-list (FILE_TO_KEY).
    parsed[FILE_TO_KEY[filename]] = result.data;
  }

  return Object.freeze(parsed as ParsedConfigBundle);
}
