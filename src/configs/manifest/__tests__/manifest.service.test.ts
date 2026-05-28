/**
 * Unit tests — manifest loader correctness + content-hash determinism.
 * @remarks Acceptance for P1-01: `loadConfigBundleRegistry()` produces a
 * deterministic content hash and rejects bundles missing required files.
 */
import { describe, expect, it } from 'vitest';

import {
  MANIFEST_REQUIRED_FILES,
  ManifestInvalidContentError,
  ManifestMissingFilesError,
  loadConfigBundleRegistry,
  sha256Hex,
} from '../index.js';
import type { ConfigFileBytes } from '../index.js';

const encoder = new TextEncoder();

function bytesFor(relativePath: string, body: string): ConfigFileBytes {
  return { relativePath, bytes: encoder.encode(body) };
}

function fakeFullManifest(): ConfigFileBytes[] {
  return MANIFEST_REQUIRED_FILES.map((name, index) =>
    bytesFor(name, `# stub ${name}\nversion: ${(index + 1).toString()}\n`),
  );
}

describe('loadConfigBundleRegistry', () => {
  it('produces a deterministic bundleSha256 for identical input regardless of file order', () => {
    const a = loadConfigBundleRegistry(fakeFullManifest());
    const reordered = [...fakeFullManifest()].toReversed();
    const b = loadConfigBundleRegistry(reordered);
    expect(a.bundleSha256).toBe(b.bundleSha256);
  });

  it('produces different bundleSha256 when ANY file content changes', () => {
    const a = loadConfigBundleRegistry(fakeFullManifest());
    const mutated = fakeFullManifest();
    mutated[0] = bytesFor(mutated[0]!.relativePath, '# tampered\n');
    const b = loadConfigBundleRegistry(mutated);
    expect(a.bundleSha256).not.toBe(b.bundleSha256);
  });

  it('throws ManifestMissingFilesError when any required file is missing', () => {
    const partial = fakeFullManifest().slice(0, 5);
    expect(() => loadConfigBundleRegistry(partial)).toThrow(ManifestMissingFilesError);
  });

  it('rejects malformed YAML content with ManifestInvalidContentError', () => {
    const broken = fakeFullManifest();
    broken[0] = bytesFor(broken[0]!.relativePath, 'key: : value\n');
    expect(() => loadConfigBundleRegistry(broken)).toThrow(ManifestInvalidContentError);
  });

  it('exposes MANIFEST_REQUIRED_FILES of length 10 (Python parity)', () => {
    expect(MANIFEST_REQUIRED_FILES).toHaveLength(10);
  });

  it('sha256Hex returns 64-character lowercase hex', () => {
    const digest = sha256Hex(encoder.encode('hello world'));
    expect(digest).toMatch(/^[\da-f]{64}$/);
    expect(digest).toBe('b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9');
  });
});
