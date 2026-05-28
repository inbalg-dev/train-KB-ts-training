/**
 * P3-01 — TSDoc/JSDoc coverage contract.
 *
 * Asserts that:
 *   1. Every exported declaration under `src/` carries a TSDoc/JSDoc block.
 *   2. The `docs:tsdoc` npm script is wired and points at the probe.
 *
 * Source-of-truth: implementation_andrules.md §15.3, §15.6.2.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();
const sourceRoot = path.join(repoRoot, 'src');
const exportRegex =
  /^export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(class|function|interface|type|enum|const|let|var|namespace)\b/u;

async function listSourceFiles(directory: string): Promise<readonly string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listSourceFiles(full)));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

function hasPrecedingDocComment(lines: readonly string[], index: number): boolean {
  for (let cursor = index - 1; cursor >= 0; cursor--) {
    const line = (lines[cursor] ?? '').trim();
    if (line === '') continue;
    if (line.endsWith('*/')) return true;
    if (line.startsWith('//')) continue;
    return false;
  }
  return false;
}

describe('P3-01 jsdoc coverage contract', () => {
  it('every public export under src/ carries a doc-comment', async () => {
    const files = await listSourceFiles(sourceRoot);
    const misses: { file: string; line: number; snippet: string }[] = [];

    for (const file of files) {
      if (file.endsWith('.test.ts') || file.endsWith('.spec.ts')) continue;
      const text = await readFile(file, 'utf8');
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? '';
        if (!exportRegex.test(line)) continue;
        if (line.includes('export type {') || line.includes('export {')) continue;
        if (line.includes('@internal')) continue;
        if (hasPrecedingDocComment(lines, i)) continue;
        misses.push({ file: path.relative(repoRoot, file), line: i + 1, snippet: line.trim() });
      }
    }

    expect(misses).toEqual([]);
  });

  it('npm script `docs:tsdoc` invokes the probe', async () => {
    const pkgRaw = await readFile(path.join(repoRoot, 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.['docs:tsdoc']).toBeDefined();
    expect(pkg.scripts?.['docs:tsdoc']).toContain('docsTsdoc');
  });

  it('TSDoc + API Extractor configs are present', async () => {
    const tsdoc = await readFile(path.join(repoRoot, 'tsdoc.json'), 'utf8');
    const apiExtractor = await readFile(path.join(repoRoot, 'api-extractor.json'), 'utf8');
    expect(tsdoc).toContain('tsdoc-base.json');
    expect(apiExtractor).toContain('api-report.md');
  });
});
