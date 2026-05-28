/**
 * Models manifest loader for the `LlmProviderPort` factory.
 * @public
 * @remarks Parses `config/models.yaml` into a typed
 * `ModelsManifest`. Each provider entry carries the env-resolved
 * knobs LiteLLM and Bedrock need plus optional per-provider defaults
 * (`temperature`, `maxTokens`) and capability tags
 * (`reasoning`, `tool_calling`, `rag`, …) — mirroring the Python pod's
 * `config/models.yaml` profile schema so behaviour is portable
 * across pods.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { load as parseYaml } from 'js-yaml';

/**
 * Provider identifiers recognised by the factory.
 * @public
 */
export type LlmProviderId = 'litellm' | 'bedrock' | 'mock';

/**
 * Free-form capability tags advertised by a provider entry.
 *
 * The factory does not interpret the tags; downstream agents and
 * orchestrators read them to decide which provider profile is
 * appropriate (e.g. `reasoning` for the planner, `tool_calling` for
 * the executor). Kept as a string union with `as const` so callers
 * get autocomplete without locking out future capability tags.
 * @public
 */
export type LlmProviderCapability = 'reasoning' | 'tool_calling' | 'rag' | 'deterministic' | 'experimental';

/**
 * One provider entry as declared in `config/models.yaml`.
 *
 * `temperature`, `maxTokens`, and `capabilities` are optional so the
 * minimal v1 manifest (id + enabled + defaultModel) keeps working
 * unchanged. Adapters reuse the values as request-level defaults
 * when callers do not supply their own.
 * @public
 */
export interface LlmProviderManifestEntry {
  readonly id: LlmProviderId;
  readonly enabled: boolean;
  readonly defaultModel: string;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly capabilities?: readonly LlmProviderCapability[];
}

/**
 * Parsed `config/models.yaml`.
 * @public
 */
export interface ModelsManifest {
  readonly providers: readonly LlmProviderManifestEntry[];
  readonly defaultProvider: LlmProviderId;
}

/**
 * Raised when the manifest file is missing, unreadable, or malformed.
 * @public
 */
export class LlmProviderConfigError extends Error {
  /**
   * Creates a config error.
   * @param message - Human-readable failure reason.
   * @param options - Standard error options (e.g. `cause`).
   */
  public constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'LlmProviderConfigError';
  }
}

const KNOWN_PROVIDER_IDS = new Set<LlmProviderId>(['litellm', 'bedrock', 'mock']);
const KNOWN_CAPABILITIES = new Set<LlmProviderCapability>([
  'reasoning',
  'tool_calling',
  'rag',
  'deterministic',
  'experimental',
]);

/**
 * Parses a YAML manifest payload into a `ModelsManifest`.
 * @param yamlText - Raw YAML text.
 * @param sourcePath - Source path for error messages.
 * @returns Frozen models manifest.
 * @throws `LlmProviderConfigError` when parsing or shape validation fails.
 */
export function parseModelsManifest(yamlText: string, sourcePath = 'models.yaml'): ModelsManifest {
  let parsed: unknown;
  try {
    parsed = parseYaml(yamlText, { filename: sourcePath });
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown YAML parse error';
    throw new LlmProviderConfigError(`failed to parse ${sourcePath}: ${reason}`, { cause: error });
  }

  if (parsed === null || typeof parsed !== 'object') {
    throw new LlmProviderConfigError(`${sourcePath} must be a YAML mapping`);
  }

  const record = parsed as Record<string, unknown>;
  const rawProviders = record['providers'];
  if (!Array.isArray(rawProviders) || rawProviders.length === 0) {
    throw new LlmProviderConfigError(`${sourcePath} must declare a non-empty 'providers' list`);
  }

  const providers: LlmProviderManifestEntry[] = [];
  for (const [index, raw] of rawProviders.entries()) {
    if (raw === null || typeof raw !== 'object') {
      throw new LlmProviderConfigError(`${sourcePath} providers[${String(index)}] must be a mapping`);
    }
    providers.push(parseProviderEntry(raw as Record<string, unknown>, sourcePath, index));
  }

  const defaultProvider = record['defaultProvider'];
  if (typeof defaultProvider !== 'string' || !KNOWN_PROVIDER_IDS.has(defaultProvider as LlmProviderId)) {
    throw new LlmProviderConfigError(
      `${sourcePath} defaultProvider must be one of ${[...KNOWN_PROVIDER_IDS].join(', ')}`,
    );
  }
  if (!providers.some((p) => p.id === defaultProvider)) {
    throw new LlmProviderConfigError(`${sourcePath} defaultProvider '${defaultProvider}' is not in the providers list`);
  }

  return Object.freeze({
    providers: Object.freeze(providers),
    defaultProvider: defaultProvider as LlmProviderId,
  });
}

function parseProviderEntry(
  entry: Record<string, unknown>,
  sourcePath: string,
  index: number,
): LlmProviderManifestEntry {
  const prefix = `${sourcePath} providers[${String(index)}]`;
  const id = entry['id'];
  if (typeof id !== 'string' || !KNOWN_PROVIDER_IDS.has(id as LlmProviderId)) {
    throw new LlmProviderConfigError(`${prefix}.id must be one of ${[...KNOWN_PROVIDER_IDS].join(', ')}`);
  }
  const enabled = entry['enabled'];
  if (typeof enabled !== 'boolean') {
    throw new LlmProviderConfigError(`${prefix}.enabled must be boolean`);
  }
  const defaultModel = entry['defaultModel'];
  if (typeof defaultModel !== 'string' || defaultModel.length === 0) {
    throw new LlmProviderConfigError(`${prefix}.defaultModel must be a non-empty string`);
  }

  const result: {
    id: LlmProviderId;
    enabled: boolean;
    defaultModel: string;
    temperature?: number;
    maxTokens?: number;
    capabilities?: readonly LlmProviderCapability[];
  } = {
    id: id as LlmProviderId,
    enabled,
    defaultModel,
  };

  if ('temperature' in entry) {
    const temperature = entry['temperature'];
    if (typeof temperature !== 'number' || Number.isNaN(temperature) || temperature < 0) {
      throw new LlmProviderConfigError(`${prefix}.temperature must be a non-negative number`);
    }
    result.temperature = temperature;
  }

  if ('maxTokens' in entry) {
    const maxTokens = entry['maxTokens'];
    if (
      typeof maxTokens !== 'number' ||
      !Number.isFinite(maxTokens) ||
      maxTokens <= 0 ||
      !Number.isInteger(maxTokens)
    ) {
      throw new LlmProviderConfigError(`${prefix}.maxTokens must be a positive integer`);
    }
    result.maxTokens = maxTokens;
  }

  if ('capabilities' in entry) {
    const capabilities = entry['capabilities'];
    if (!Array.isArray(capabilities)) {
      throw new LlmProviderConfigError(`${prefix}.capabilities must be a list of strings`);
    }
    const validated: LlmProviderCapability[] = [];
    for (const cap of capabilities) {
      if (typeof cap !== 'string' || !KNOWN_CAPABILITIES.has(cap as LlmProviderCapability)) {
        throw new LlmProviderConfigError(
          `${prefix}.capabilities[*] must be one of ${[...KNOWN_CAPABILITIES].join(', ')} (got ${JSON.stringify(cap)})`,
        );
      }
      validated.push(cap as LlmProviderCapability);
    }
    result.capabilities = Object.freeze(validated);
  }

  return Object.freeze(result);
}

/* eslint-disable n/no-process-env -- Configuration loader resolves manifest path from deployment environment once at boot. */
/**
 * Locates and reads `config/models.yaml` from disk.
 *
 * Searches `MODELS_MANIFEST_PATH` env first, otherwise resolves
 * `config/models.yaml` relative to `process.cwd()`.
 * @param env - Optional environment map (defaults to `process.env`).
 * @returns Parsed manifest.
 * @throws `LlmProviderConfigError` when the file cannot be read or parsed.
 */
export async function loadModelsManifest(env: NodeJS.ProcessEnv = process.env): Promise<ModelsManifest> {
  const explicit = env['MODELS_MANIFEST_PATH'];
  const candidate =
    typeof explicit === 'string' && explicit.length > 0
      ? path.resolve(explicit)
      : path.resolve(process.cwd(), 'config', 'models.yaml');

  let yamlText: string;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Path comes from env or fixed default and is resolved before read.
    yamlText = await readFile(candidate, { encoding: 'utf8' });
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown read error';
    throw new LlmProviderConfigError(`failed to read models manifest at ${candidate}: ${reason}`, {
      cause: error,
    });
  }

  return parseModelsManifest(yamlText, candidate);
}
/* eslint-enable n/no-process-env */
