/**
 * Integration tests — `loadParsedConfigBundleFromFilesystem` against
 * the repo's real `config/` directory.
 *
 * Confirms that the runtime composition root will see typed values
 * for every YAML the user ships, and that the bundle SHA-256 is
 * non-empty so server.ts can advertise it as the runtime
 * `bundleHash`.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { loadParsedConfigBundleFromFilesystem } from '../index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoConfigDirectory = path.resolve(here, '..', '..', '..', '..', 'config');

describe('loadParsedConfigBundleFromFilesystem — real config/', () => {
  it('returns both raw and per-file-typed views with a stable bundle hash', async () => {
    const loaded = await loadParsedConfigBundleFromFilesystem(repoConfigDirectory);
    expect(loaded.bundle.bundleSha256).toMatch(/^[\da-f]{64}$/u);
    expect(loaded.bundle.files.length).toBeGreaterThanOrEqual(10);
    expect(loaded.parsed.agentCard.agent.name.length).toBeGreaterThan(0);
    expect(loaded.parsed.auth.issuer.length).toBeGreaterThan(0);
    expect(Array.isArray(loaded.parsed.guardrails.chain)).toBe(true);
    expect(loaded.parsed.observability).toBeDefined();
    expect(loaded.parsed.rateLimits.defaults.capacity).toBeGreaterThan(0);
    expect(loaded.parsed.tasks.defaults.maxAttempts).toBeGreaterThan(0);
  });

  it('produces a deterministic bundle hash across two consecutive loads', async () => {
    const a = await loadParsedConfigBundleFromFilesystem(repoConfigDirectory);
    const b = await loadParsedConfigBundleFromFilesystem(repoConfigDirectory);
    expect(a.bundle.bundleSha256).toBe(b.bundle.bundleSha256);
  });
});
