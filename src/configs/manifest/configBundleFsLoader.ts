/**
 * Filesystem loader for the runtime manifest-driven config bundle.
 *
 * Reads `<configDirectory>/<file>.yaml` for every name in
 * {@link MANIFEST_REQUIRED_FILES} from disk, feeds the bytes into the
 * pure {@link loadConfigBundleRegistry} hasher, and returns the
 * frozen, content-addressed {@link ConfigBundle} the runtime caches.
 *
 * Lives next to the pure manifest service so I/O stays out of the
 * core hasher (the pure service can be reused by tests, sandboxed
 * loaders, and S3 / Secrets Manager fetchers). The composition root
 * (`src/server.ts`) is the only module that knows the absolute path
 * of the deployed `config/` directory.
 *
 * Source-of-truth: implementation_andrules.md §4.1 (manifest-driven
 * config) and §11.5 (folder shape).
 * @public
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { MANIFEST_REQUIRED_FILES } from './manifest.constants.js';
import { ManifestError, ManifestInvalidContentError, ManifestMissingFilesError } from './manifest.errors.js';
import { parseConfigBundle, type ParsedConfigBundle } from './manifest.parsed.js';
import { loadConfigBundleRegistry } from './manifest.service.js';
import type { ConfigBundle, ConfigFileBytes } from './manifest.types.js';

/**
 * Raised when the caller points the loader at a config directory that
 * does not exist or is not a directory.
 * @public
 */
export class ConfigBundleDirectoryNotFoundError extends ManifestError {
  public override readonly code = 'CONFIG_BUNDLE_DIRECTORY_NOT_FOUND';
  public override readonly name = 'ConfigBundleDirectoryNotFoundError';
  public readonly configDirectory: string;

  /**
   * Constructs the error.
   * @param configDirectory - Absolute path to the missing config directory.
   */
  public constructor(configDirectory: string) {
    super(`Config bundle directory not found: ${configDirectory}`);
    this.configDirectory = configDirectory;
  }
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Existence probe for a caller-supplied path; no read or write occurs.
    const stats = await stat(p);
    return stats.isDirectory();
  } catch {
    return false;
  }
}

async function readManifestFileBytes(configDirectory: string, relativePath: string): Promise<ConfigFileBytes> {
  const absolute = path.join(configDirectory, relativePath);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Path is composed from a caller-supplied config directory and a fixed allow-list of required filenames (MANIFEST_REQUIRED_FILES).
  const buffer = await readFile(absolute);
  return { relativePath, bytes: new Uint8Array(buffer) };
}

/**
 * Loads, parses, fingerprints, and freezes the runtime config bundle
 * at `<configDirectory>/`.
 *
 * Reads every file in {@link MANIFEST_REQUIRED_FILES}. Any extra
 * YAML files in the directory are deliberately ignored so cosmetic
 * additions never drift the bundle hash; the required-set is the
 * contract.
 * @param configDirectory - Absolute path to the deployed `config/`
 *   directory (the parent of `agent-card.yaml`, `auth.yaml`, ...).
 * @returns Frozen, content-addressed {@link ConfigBundle}.
 * @throws {@link ConfigBundleDirectoryNotFoundError} When the
 *   directory is missing.
 * @throws {@link ManifestMissingFilesError} When any of the ten
 *   required manifest YAML files is absent. Re-thrown from the pure
 *   service.
 * @throws {@link ManifestInvalidContentError} When any file is not
 *   valid YAML. Re-thrown from the pure service.
 */
export async function loadConfigBundleFromFilesystem(configDirectory: string): Promise<ConfigBundle> {
  if (!(await isDirectory(configDirectory))) {
    throw new ConfigBundleDirectoryNotFoundError(configDirectory);
  }

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Enumerating contents of a caller-supplied directory; results are filtered against a fixed allow-list before any subsequent read.
  const entries = await readdir(configDirectory);
  const presentRequired = MANIFEST_REQUIRED_FILES.filter((required) => entries.includes(required));

  if (presentRequired.length !== MANIFEST_REQUIRED_FILES.length) {
    const missing = MANIFEST_REQUIRED_FILES.filter((required) => !presentRequired.includes(required));
    throw new ManifestMissingFilesError(missing);
  }

  const fileBytes = await Promise.all(presentRequired.map((entry) => readManifestFileBytes(configDirectory, entry)));

  return loadConfigBundleRegistry(fileBytes);
}

/**
 * Loaded bundle with both raw and per-file-typed views.
 * @public
 */
export interface LoadedConfigBundle {
  readonly bundle: ConfigBundle;
  readonly parsed: ParsedConfigBundle;
}

/**
 * Loads the runtime config bundle from `configDirectory` *and*
 * validates each file against its per-file Zod schema.
 *
 * Returns both the raw {@link ConfigBundle} (carries the canonical
 * SHA-256 fingerprint and per-file content hashes) and a typed
 * {@link ParsedConfigBundle} the composition root can pass straight to
 * runtime consumers. Failure modes are inherited from
 * {@link loadConfigBundleFromFilesystem} plus per-file shape errors
 * surfaced as {@link ManifestInvalidContentError}.
 * @param configDirectory - Absolute path to the deployed `config/`
 *   directory (the parent of `agent-card.yaml`, `auth.yaml`, ...).
 * @returns Frozen, content-addressed bundle paired with a typed
 *   per-file view.
 * @throws Forwarded from {@link loadConfigBundleFromFilesystem} and
 *   from {@link parseConfigBundle}.
 */
export async function loadParsedConfigBundleFromFilesystem(configDirectory: string): Promise<LoadedConfigBundle> {
  const bundle = await loadConfigBundleFromFilesystem(configDirectory);
  const parsed = parseConfigBundle(bundle);
  return Object.freeze({ bundle, parsed });
}
