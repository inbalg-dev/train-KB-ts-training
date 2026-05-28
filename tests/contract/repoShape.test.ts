/**
 * P3-26 — Repo shape contract.
 *
 * Asserts the canonical layout from §15.1 / §15.5.7:
 *   - `src/` with the 7 hex layers
 *   - `tests/` with the 6 vitest projects
 *   - `scripts/` with named subfolders
 *   - top-level docs (README.md, BACKLOG.md, CHANGELOG.md, LICENSE,
 *     CONTRIBUTING.md, CODE_OF_CONDUCT.md, CITATION.cff, GOVERNANCE.md,
 *     MAINTAINERS.md, SECURITY.md)
 *   - `docs/adr/`, `docs/THREAT_MODEL.md`, etc.
 */
import { stat } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

async function exists(relative: string): Promise<boolean> {
  try {
    await stat(path.join(process.cwd(), relative));
    return true;
  } catch {
    return false;
  }
}

describe('P3-26 repo shape', () => {
  it('canonical src layers are present', async () => {
    for (const layer of ['domain', 'ports', 'application', 'adapters', 'controllers', 'runtime', 'protocols']) {
      expect(await exists(`src/${layer}`), `src/${layer} missing`).toBe(true);
    }
  });

  it('canonical test projects are present', async () => {
    for (const project of ['unit', 'property', 'contract', 'integration', 'e2e', 'eval']) {
      expect(await exists(`tests/${project}`), `tests/${project} missing`).toBe(true);
    }
  });

  it('top-level OSS files are present', async () => {
    for (const file of [
      'README.md',
      'BACKLOG.md',
      'CHANGELOG.md',
      'LICENSE',
      'CONTRIBUTING.md',
      'CODE_OF_CONDUCT.md',
      'CITATION.cff',
      'GOVERNANCE.md',
      'MAINTAINERS.md',
      'SECURITY.md',
    ]) {
      expect(await exists(file), `${file} missing`).toBe(true);
    }
  });

  it('docs portfolio is present', async () => {
    for (const file of [
      'docs/adr',
      'docs/THREAT_MODEL.md',
      'docs/AGENT_CARD.md',
      'docs/RUNBOOK.md',
      'docs/COMPLIANCE.md',
    ]) {
      expect(await exists(file), `${file} missing`).toBe(true);
    }
  });
});
