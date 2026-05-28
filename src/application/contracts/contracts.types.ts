/**
 * Types for the vertical-agent contract loader.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.2 (vertical-agent
 * contracts). Each contract is a markdown file under `vertical-agent/`. The
 * loader returns a frozen, content-addressed bundle so hot reloads can
 * compare bundles by hash.
 */

/**
 * Raw bytes of a single contract file.
 * @public
 */
export interface ContractFileBytes {
  readonly relativePath: string;
  readonly bytes: Uint8Array;
}

/**
 * One loaded contract file.
 * @public
 */
export interface ContractFileEntry {
  readonly relativePath: string;
  readonly contentSha256: string;
  readonly markdown: string;
}

/**
 * Frozen contract bundle.
 * @public
 */
export interface ContractBundle {
  readonly bundleSha256: string;
  readonly files: readonly ContractFileEntry[];
}
