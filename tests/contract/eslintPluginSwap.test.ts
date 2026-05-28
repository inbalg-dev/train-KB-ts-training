/**
 * P3-29 — Vitest-flavoured ESLint plugin in use.
 *
 * `eslint-plugin-vitest-globals` (deprecated) → `@vitest/eslint-plugin`.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('P3-29 ESLint vitest plugin swap', () => {
  it('eslint config imports @vitest/eslint-plugin', async () => {
    const text = await readFile(path.join(process.cwd(), 'eslint.config.mjs'), 'utf8');
    expect(text).toContain("from '@vitest/eslint-plugin'");
    expect(text).not.toContain('eslint-plugin-vitest-globals');
  });

  it('package.json devDeps include @vitest/eslint-plugin', async () => {
    const pkg = JSON.parse(await readFile(path.join(process.cwd(), 'package.json'), 'utf8')) as {
      devDependencies?: Record<string, string>;
    };
    expect(pkg.devDependencies?.['@vitest/eslint-plugin']).toBeDefined();
  });
});
