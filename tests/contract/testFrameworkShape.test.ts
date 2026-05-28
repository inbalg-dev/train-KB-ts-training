/**
 * P3-12 / P3-25 — Test framework shape contract.
 *
 * Asserts the §13.2 / §13.15 test pyramid is wired:
 *   - 6 vitest projects (unit, property, contract, integration, e2e, eval).
 *   - npm scripts route per-project.
 *   - vitest dependency pinned to ^4.x.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();

describe('P3-12 / P3-25 test framework shape', () => {
  it('vitest workspace declares 6 projects', async () => {
    const config = await readFile(path.join(repoRoot, 'vitest.config.ts'), 'utf8');
    const expected = ['unit', 'property', 'contract', 'integration', 'e2e', 'eval'];
    for (const name of expected) {
      expect(config, `vitest.config.ts missing project ${name}`).toContain(`name: '${name}'`);
    }
  });

  it('npm scripts route per project', async () => {
    const pkgRaw = await readFile(path.join(repoRoot, 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as {
      scripts?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const scripts = pkg.scripts ?? {};
    for (const key of [
      'test',
      'test:unit',
      'test:contract',
      'test:integration',
      'test:e2e',
      'test:eval',
      'test:property',
      'test:coverage',
    ]) {
      expect(scripts[key], `missing script ${key}`).toBeDefined();
    }
  });

  it('vitest dependency pinned to ^4.x', async () => {
    const pkgRaw = await readFile(path.join(repoRoot, 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as { devDependencies?: Record<string, string> };
    const v = pkg.devDependencies?.['vitest'];
    expect(v).toMatch(/^\^4\./u);
  });
});
