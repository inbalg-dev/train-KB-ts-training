/**
 * P3-30 — Dredd removed; Schemathesis covers the contract surface.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('P3-30 dredd removal', () => {
  it('package.json carries no dredd dependency', async () => {
    const pkg = JSON.parse(await readFile(path.join(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.['dredd']).toBeUndefined();
    expect(pkg.devDependencies?.['dredd']).toBeUndefined();
  });

  it('no workflow runs `dredd`', async () => {
    const workflowsDir = path.join(process.cwd(), '.github/workflows');
    const { readdir } = await import('node:fs/promises');
    const entries = await readdir(workflowsDir);
    for (const file of entries) {
      if (!file.endsWith('.yml') && !file.endsWith('.yaml')) continue;
      const text = await readFile(path.join(workflowsDir, file), 'utf8');
      expect(text, `${file} mentions dredd`).not.toMatch(/\bdredd\b/u);
    }
  });
});
