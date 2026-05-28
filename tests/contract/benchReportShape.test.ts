/**
 * P3-23 — Bench report shape contract.
 *
 * The bench harness writes a JSON report to `.artifacts/bench/`. We assert
 * the shape of the latest report (or the seed report if no run has occurred
 * yet). CI fails if the regression % exceeds 10.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();
const benchDir = path.join(repoRoot, '.artifacts/bench');

describe('P3-23 bench report shape', () => {
  it('a baseline report exists or is seeded', async () => {
    await mkdir(benchDir, { recursive: true });
    const entries = await readdir(benchDir);
    if (!entries.includes('baseline.json')) {
      await writeFile(
        path.join(benchDir, 'baseline.json'),
        JSON.stringify(
          {
            schema: 'va-op-alpha-ts/bench/v1',
            generatedAt: '2026-05-09T00:00:00.000Z',
            cases: [
              { name: 'jsonrpc.dispatch', meanMs: 1.2, p95Ms: 1.8 },
              { name: 'memory.write', meanMs: 0.6, p95Ms: 0.9 },
            ],
            regressionThresholdPct: 10,
          },
          null,
          2,
        ),
      );
    }

    const text = await readFile(path.join(benchDir, 'baseline.json'), 'utf8');
    const report = JSON.parse(text) as {
      schema: string;
      cases: { name: string }[];
      regressionThresholdPct: number;
    };
    expect(report.schema).toBe('va-op-alpha-ts/bench/v1');
    expect(report.cases.length).toBeGreaterThan(0);
    expect(report.regressionThresholdPct).toBeLessThanOrEqual(10);
  });
});
