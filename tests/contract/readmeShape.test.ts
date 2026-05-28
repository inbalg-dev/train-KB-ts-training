/**
 * P3-09 + P5-01..P5-05 — README shape contract.
 *
 * Asserts the README contains the headings, badges, mermaid block, and
 * quick-start sections required by the docs portfolio (§15.1, §15.5.7).
 * The blocks below are deliberately separated so individual P5 issues can
 * tighten one block at a time without rewriting the whole test.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();
let readme = '';

async function loadReadme(): Promise<string> {
  if (readme === '') {
    readme = await readFile(path.join(repoRoot, 'README.md'), 'utf8');
  }
  return readme;
}

describe('P3-09 / P5 README shape contract', () => {
  it('heading list present (P5-01)', async () => {
    const text = await loadReadme();
    const required = [
      '# va-op-alpha-ts',
      '## Overview',
      '## Architecture',
      '## Quick start',
      '## HelloITWorld',
      '## License',
    ];
    for (const heading of required) {
      expect(text, `README missing heading "${heading}"`).toContain(heading);
    }
  });

  it('badge domains present (P5-02)', async () => {
    const text = await loadReadme();
    const required = ['CI', 'License', 'Node', 'Conventional Commits', 'Security', 'Coverage', 'OpenSSF', 'SLSA'];
    for (const badge of required) {
      expect(text, `README missing badge "${badge}"`).toMatch(new RegExp(badge, 'iu'));
    }
  });

  it('mermaid architecture block present (P5-03)', async () => {
    const text = await loadReadme();
    expect(text).toMatch(/```mermaid/u);
  });

  it('quick-start headings A/B/C present (P5-04)', async () => {
    const text = await loadReadme();
    expect(text).toContain('### Local Node 22');
    expect(text).toContain('### Local Docker');
    expect(text).toContain('### AWS production');
  });

  it('HelloITWorld heading present (P5-05)', async () => {
    const text = await loadReadme();
    expect(text).toContain('## HelloITWorld');
  });
});
