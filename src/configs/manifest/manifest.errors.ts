/**
 * Typed errors raised by the manifest-driven configuration service.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.1.
 */

/**
 * Base class for every manifest service error.
 * @public
 */
export abstract class ManifestError extends Error {
  public abstract readonly code: string;
  public override readonly name: string = 'ManifestError';
}

/**
 * Thrown when one or more required manifest files are missing.
 * @public
 */
export class ManifestMissingFilesError extends ManifestError {
  public override readonly code = 'MANIFEST_MISSING_FILES';
  public override readonly name = 'ManifestMissingFilesError';
  public readonly missing: readonly string[];

  /**
   * Constructs the error.
   * @param missing - Filenames that were expected but not found.
   * @returns Manifest error instance whose `.message` is deterministic.
   */
  public constructor(missing: readonly string[]) {
    const sortedMissing = [...missing].toSorted();
    super(`Manifest is missing required files: ${sortedMissing.join(', ')}`);
    this.missing = sortedMissing;
  }
}

/**
 * Thrown when YAML parsing or shape validation fails for a specific file.
 * @public
 */
export class ManifestInvalidContentError extends ManifestError {
  public override readonly code = 'MANIFEST_INVALID_CONTENT';
  public override readonly name = 'ManifestInvalidContentError';
  public readonly relativePath: string;

  /**
   * Constructs the error.
   * @param relativePath - File whose content failed validation.
   * @param reason - Human-readable parser/validation reason.
   * @returns Manifest error instance whose `.message` is deterministic.
   */
  public constructor(relativePath: string, reason: string) {
    super(`Manifest file '${relativePath}' is invalid: ${reason}`);
    this.relativePath = relativePath;
  }
}
