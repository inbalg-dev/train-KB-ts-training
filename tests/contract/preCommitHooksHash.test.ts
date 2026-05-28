/**
 * P3-07 — Husky hook integrity contract.
 *
 * Pre-commit gate is only meaningful if the on-disk hook matches the SHA-256
 * recorded in `tests/fixtures/husky-hashes.json`. Any drift of `.husky/*`
 * fails this contract test, forcing the diff into a reviewed PR.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

interface HuskyHashFixture {
  readonly _doc?: string;
  readonly _source?: string;
  readonly [hookPath: string]: string | undefined;
}

const repoRoot = process.cwd();

describe('P3-07 husky hook hash contract', () => {
  it('every recorded husky hook has a matching on-disk SHA-256', async () => {
    const fixturePath = path.join(repoRoot, 'tests/fixtures/husky-hashes.json');
    const raw = await readFile(fixturePath, 'utf8');
    const fixture = JSON.parse(raw) as HuskyHashFixture;

    const entries = Object.entries(fixture).filter(([key, value]) => !key.startsWith('_') && typeof value === 'string');
    expect(entries.length).toBeGreaterThan(0);

    for (const [hookPath, expectedHash] of entries) {
      const contents = await readFile(path.join(repoRoot, hookPath));
      const actual = createHash('sha256').update(contents).digest('hex');
      expect(actual, `husky hook ${hookPath} drift detected`).toBe(expectedHash);
    }
  });
});
