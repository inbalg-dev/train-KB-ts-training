/**
 * Manifest-driven configuration loader.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.1 + §10.5 #19
 * (X-1 / S-CFG-1 — content fingerprint enables tamper detection and
 * cache-key derivation). The service is **pure**: callers pass in the
 * already-read file bytes (so the runtime owns I/O and `n/no-sync`
 * compliance is preserved). The output is a frozen, content-addressed
 * bundle the runtime caches.
 */
import { createHash } from 'node:crypto';

import { load as parseYaml } from 'js-yaml';

import { MANIFEST_REQUIRED_FILES } from './manifest.constants.js';
import { ManifestInvalidContentError, ManifestMissingFilesError } from './manifest.errors.js';
import type { ConfigBundle, ConfigFileBytes, ConfigFileEntry } from './manifest.types.js';

/**
 * SHA-256 of `bytes` as lowercase hex.
 * @param bytes - Raw bytes to fingerprint.
 * @returns 64-character lowercase hex digest.
 */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Parses, validates, and fingerprints a manifest of YAML config files.
 *
 * The bundle SHA-256 is computed over `relativePath\u0000contentSha256\n` per
 * file in lexicographic order — deterministic across platforms and runs.
 * @param files - Raw bytes of every YAML file in the manifest.
 * @returns Frozen, content-addressed bundle.
 * @throws {@link ManifestMissingFilesError} If any required file is missing.
 * @throws {@link ManifestInvalidContentError} If YAML parsing fails.
 */
export function loadConfigBundleRegistry(files: readonly ConfigFileBytes[]): ConfigBundle {
  const required = new Set<string>(MANIFEST_REQUIRED_FILES);
  const present = new Set<string>(files.map((f) => f.relativePath));
  const missing: string[] = [];
  for (const requiredFile of required) {
    if (!present.has(requiredFile)) {
      missing.push(requiredFile);
    }
  }
  if (missing.length > 0) {
    throw new ManifestMissingFilesError(missing);
  }

  const entries: ConfigFileEntry[] = [];
  for (const file of files) {
    let parsed: unknown;
    try {
      parsed = parseYaml(new TextDecoder('utf-8').decode(file.bytes), {
        filename: file.relativePath,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown YAML parse error';
      throw new ManifestInvalidContentError(file.relativePath, reason);
    }
    entries.push({
      relativePath: file.relativePath,
      contentSha256: sha256Hex(file.bytes),
      content: parsed ?? undefined,
    });
  }

  const sortedEntries = entries.toSorted((a, b) => a.relativePath.localeCompare(b.relativePath));

  const bundleHasher = createHash('sha256');
  for (const entry of sortedEntries) {
    bundleHasher.update(entry.relativePath, 'utf8');
    bundleHasher.update(Uint8Array.of(0));
    bundleHasher.update(entry.contentSha256, 'utf8');
    bundleHasher.update(Uint8Array.of(10));
  }
  const bundleSha256 = bundleHasher.digest('hex');

  return Object.freeze({
    bundleSha256,
    files: Object.freeze(sortedEntries.map((entry) => Object.freeze(entry))),
  });
}
