/**
 * Types for the manifest-driven configuration service.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.1 (manifest-driven
 * config) + §11.5 (folder shape). The manifest is a `config/` directory of
 * YAML files; each file is parsed, validated by Zod, fingerprinted by
 * SHA-256 of its canonical bytes, and made available to the runtime as a
 * frozen, content-addressed bundle.
 */

/**
 * Raw bytes of a single YAML config file plus its filename.
 * @public
 */
export interface ConfigFileBytes {
  readonly relativePath: string;
  readonly bytes: Uint8Array;
}

/**
 * One parsed config file, including its content fingerprint.
 * @public
 */
export interface ConfigFileEntry {
  readonly relativePath: string;
  readonly contentSha256: string;
  readonly content: unknown;
}

/**
 * Resolved manifest bundle the runtime consumes.
 * @public
 */
export interface ConfigBundle {
  readonly bundleSha256: string;
  readonly files: readonly ConfigFileEntry[];
}
