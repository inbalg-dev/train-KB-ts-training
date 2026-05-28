/**
 * Typed errors raised by the contract loader.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.2.
 */

/**
 * Base class for every contract loader error.
 * @public
 */
export abstract class ContractsError extends Error {
  public abstract readonly code: string;
  public override readonly name: string = 'ContractsError';
}

/**
 * Thrown when one or more required contract files are missing.
 * @public
 */
export class ContractsMissingFilesError extends ContractsError {
  public override readonly code = 'CONTRACTS_MISSING_FILES';
  public override readonly name = 'ContractsMissingFilesError';
  public readonly missing: readonly string[];

  /**
   * Constructs the error.
   * @param missing - Filenames that were expected but not found.
   * @returns Contracts error instance whose `.message` is deterministic.
   */
  public constructor(missing: readonly string[]) {
    const sortedMissing = [...missing].toSorted();
    super(`Contract bundle is missing required files: ${sortedMissing.join(', ')}`);
    this.missing = sortedMissing;
  }
}
