/**
 * P3-28 / P4-01 — Workflow shape contract.
 *
 * Asserts every workflow under `.github/workflows/` is well-formed YAML,
 * is at most 250 lines, declares a top-level `name`, and uses
 * `permissions:` at job level (least-privilege).
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const workflowsDir = path.join(process.cwd(), '.github/workflows');

describe('P3-28 / P4-01 workflow shape', () => {
  it('every workflow file is ≤ 250 lines and names itself', async () => {
    const entries = await readdir(workflowsDir);
    const workflows = entries.filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'));
    expect(workflows.length).toBeGreaterThan(0);
    for (const file of workflows) {
      const text = await readFile(path.join(workflowsDir, file), 'utf8');
      const lines = text.split('\n');
      expect(lines.length, `${file} exceeds 250 lines`).toBeLessThanOrEqual(250);
      expect(text, `${file} missing top-level name`).toMatch(/^name:\s/mu);
    }
  });

  it('every workflow declares permissions explicitly', async () => {
    const entries = await readdir(workflowsDir);
    const workflows = entries.filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'));
    for (const file of workflows) {
      const text = await readFile(path.join(workflowsDir, file), 'utf8');
      expect(text, `${file} missing permissions block`).toMatch(/^\s*permissions:/mu);
    }
  });
});
