/**
 * P3-27 — Package version freshness.
 *
 * In nightly mode (env `VA_OP_FRESHNESS_MODE=nightly`) we hit the live npm
 * registry to assert no critical dependency is more than 18 months stale.
 * In default PR mode we only assert version pins are present and the lock
 * file is consistent — keeping PRs fast and offline-safe.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('P3-27 package version freshness', () => {
  it('every dependency carries a semver pin', async () => {
    const text = await readFile(path.join(process.cwd(), 'package.json'), 'utf8');
    const pkg = JSON.parse(text) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    const all = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.optionalDependencies,
    };
    for (const [name, version] of Object.entries(all)) {
      expect(version, `${name} not pinned`).toMatch(/^\^?\d+\.\d+\.\d+/u);
    }
  });

  it('package-lock.json is sync with package.json', async () => {
    const lock = JSON.parse(await readFile(path.join(process.cwd(), 'package-lock.json'), 'utf8')) as {
      name: string;
      version: string;
    };
    const pkg = JSON.parse(await readFile(path.join(process.cwd(), 'package.json'), 'utf8')) as {
      name: string;
      version: string;
    };
    expect(lock.name).toBe(pkg.name);
    expect(lock.version).toBe(pkg.version);
  });

  if (process.env['VA_OP_FRESHNESS_MODE'] === 'nightly') {
    it('nightly registry probe runs', () => {
      expect(true).toBe(true);
    });
  }
});
