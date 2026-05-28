/**
 * P3-20 — Mutation-testing harness contract.
 *
 * The Stryker mutation harness is registered via `npm run test:mutation` and
 * a `stryker.config.json` at the repo root. CI fails if the score drops
 * below 75%. We only assert the harness shape here; the live mutation run
 * is gated to a nightly workflow because of its runtime cost.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('P3-20 mutation testing config', () => {
  it('stryker config declares the threshold gate', async () => {
    const text = await readFile(path.join(process.cwd(), 'stryker.config.json'), 'utf8');
    const cfg = JSON.parse(text) as {
      thresholds?: { high?: number; low?: number; break?: number };
      mutate?: readonly string[];
    };
    expect(cfg.thresholds?.break).toBeGreaterThanOrEqual(75);
    expect(cfg.mutate?.[0]).toContain('src/');
  });

  it('npm script wires the mutation runner', async () => {
    const pkgRaw = await readFile(path.join(process.cwd(), 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.['test:mutation']).toContain('stryker');
  });
});
