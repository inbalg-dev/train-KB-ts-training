/**
 * P3-10 — Release-notes-present contract.
 *
 * Every `feat:`/`fix:`/`perf:` change must update either CHANGELOG.md or
 * carry a `.changeset/*.md` file. We assert presence of the artifact set
 * (CHANGELOG.md or .changeset/) — the per-PR enforcement happens in
 * `pr-changelog.yml` (P3-06).
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();

describe('P3-10 release-notes-present contract', () => {
  it('CHANGELOG.md or .changeset/ exists at repo root', async () => {
    const entries = new Set(await readdir(repoRoot));
    expect(entries.has('CHANGELOG.md') || entries.has('.changeset')).toBe(true);
  });

  it('CHANGELOG.md follows Keep-a-Changelog header', async () => {
    const entries = new Set(await readdir(repoRoot));
    if (!entries.has('CHANGELOG.md')) return;
    const text = await readFile(path.join(repoRoot, 'CHANGELOG.md'), 'utf8');
    expect(text).toContain('# Changelog');
    expect(text).toMatch(/Keep a Changelog/u);
  });

  it('pr-changelog workflow gates feat/fix/perf PRs', async () => {
    const workflow = await readFile(path.join(repoRoot, '.github/workflows/pr-changelog.yml'), 'utf8');
    expect(workflow).toContain('pull_request');
    expect(workflow).toContain('CHANGELOG.md');
  });
});
