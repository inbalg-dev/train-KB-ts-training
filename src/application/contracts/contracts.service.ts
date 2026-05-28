/**
 * Vertical-agent contract loader.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.2. Mirrors the
 * shape of `@configs/manifest/manifest.service` so callers can reuse the
 * mental model. The service is **pure**: callers pass file bytes, the
 * loader fingerprints + freezes them.
 */
import { createHash } from 'node:crypto';

import { CONTRACT_REQUIRED_FILES } from './contracts.constants.js';
import { ContractsMissingFilesError } from './contracts.errors.js';
import type { ContractBundle, ContractFileBytes, ContractFileEntry } from './contracts.types.js';

/**
 * SHA-256 of `bytes` as lowercase hex.
 * @param bytes - Raw bytes to fingerprint.
 * @returns 64-character lowercase hex digest.
 */
function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Options accepted by {@link loadContractBundle}.
 * @public
 */
export interface LoadContractBundleOptions {
  /**
   * Filenames the loader MUST find in `files`. Defaults to
   * {@link CONTRACT_REQUIRED_FILES} — the legacy pod-wide
   * `vertical-agent/*.md` layout. Per-agent loaders pass
   * `AGENT_CONTRACT_REQUIRED_FILES` instead.
   */
  readonly required?: readonly string[];
}

/**
 * Loads, fingerprints, and freezes a contract bundle.
 * @param files - Raw bytes of every markdown contract file.
 * @param options - Optional overrides such as a per-agent required-file set.
 * @returns Frozen, content-addressed contract bundle.
 * @throws {@link ContractsMissingFilesError} When any required file is absent.
 */
export function loadContractBundle(
  files: readonly ContractFileBytes[],
  options: LoadContractBundleOptions = {},
): ContractBundle {
  const required = new Set<string>(options.required ?? CONTRACT_REQUIRED_FILES);
  const present = new Set<string>(files.map((f) => f.relativePath));
  const missing: string[] = [];
  for (const requiredFile of required) {
    if (!present.has(requiredFile)) {
      missing.push(requiredFile);
    }
  }
  if (missing.length > 0) {
    throw new ContractsMissingFilesError(missing);
  }

  const decoder = new TextDecoder('utf-8');
  const entries: ContractFileEntry[] = files.map((file) => ({
    relativePath: file.relativePath,
    contentSha256: sha256Hex(file.bytes),
    markdown: decoder.decode(file.bytes),
  }));
  const sortedEntries = entries.toSorted((a, b) => a.relativePath.localeCompare(b.relativePath));

  const hasher = createHash('sha256');
  for (const entry of sortedEntries) {
    hasher.update(entry.relativePath, 'utf8');
    hasher.update(Uint8Array.of(0));
    hasher.update(entry.contentSha256, 'utf8');
    hasher.update(Uint8Array.of(10));
  }
  const bundleSha256 = hasher.digest('hex');

  return Object.freeze({
    bundleSha256,
    files: Object.freeze(sortedEntries.map((entry) => Object.freeze(entry))),
  });
}
