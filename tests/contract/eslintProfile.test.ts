/**
 * P3-08 — ESLint strict profile contract.
 *
 * Asserts the strict bar required by §15.6.2 of implementation_andrules.md.
 * The lint config must extend the typescript-eslint strictTypeChecked +
 * stylisticTypeChecked recommendation, enable JSDoc / TSDoc, import-x,
 * unicorn, security, n, and prettier (last). Drift here breaks the gold
 * OpenSSF Best Practices criterion for documented quality gates.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('P3-08 eslint strict profile contract', () => {
  it('eslint.config.mjs wires the strict-bar plugin set', async () => {
    const config = await readFile(path.join(process.cwd(), 'eslint.config.mjs'), 'utf8');
    const required = [
      'tseslint.configs.strictTypeChecked',
      'tseslint.configs.stylisticTypeChecked',
      'eslint-plugin-import-x',
      'eslint-plugin-jsdoc',
      'eslint-plugin-tsdoc',
      'eslint-plugin-unicorn',
      'eslint-plugin-promise',
      'eslint-plugin-security',
      'eslint-plugin-n',
      'eslint-config-prettier',
      '@stylistic/eslint-plugin',
    ];
    for (const token of required) {
      expect(config, `eslint config missing ${token}`).toContain(token);
    }
  });

  it('strict typescript rules are present', async () => {
    const config = await readFile(path.join(process.cwd(), 'eslint.config.mjs'), 'utf8');
    const requiredRules = [
      '@typescript-eslint/no-floating-promises',
      '@typescript-eslint/strict-boolean-expressions',
      '@typescript-eslint/switch-exhaustiveness-check',
      '@typescript-eslint/no-non-null-assertion',
      '@typescript-eslint/explicit-module-boundary-types',
      '@typescript-eslint/consistent-type-imports',
      '@typescript-eslint/no-unsafe-argument',
    ];
    for (const rule of requiredRules) {
      expect(config, `eslint config missing rule ${rule}`).toContain(rule);
    }
  });

  it('hexagonal boundary zones configured via import-x', async () => {
    const config = await readFile(path.join(process.cwd(), 'eslint.config.mjs'), 'utf8');
    expect(config).toContain('import-x/no-restricted-paths');
    expect(config).toContain('src/domain/**');
    expect(config).toContain('src/ports/**');
    expect(config).toContain('src/adapters/**');
    expect(config).toContain('src/runtime/**');
  });
});
