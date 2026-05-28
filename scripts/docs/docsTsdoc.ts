/**
 * scripts/docsTsdoc.ts — TSDoc/JSDoc coverage probe (P3-01).
 *
 * Source-of-truth: implementation_andrules.md §15.3, §15.6.2.
 *
 * Implementation: walks every `.ts` file under `src/` and asserts that every
 * exported declaration carries a TSDoc/JSDoc block. We deliberately keep this
 * a thin gate (delegating depth checks to ESLint `eslint-plugin-tsdoc` and
 * `eslint-plugin-jsdoc`); this script just refuses the case where a public
 * symbol is exported with NO doc comment at all.
 *
 * Exit codes:
 *   0 — every public export carries a doc-comment.
 *   1 — at least one public export is missing a doc-comment.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sourceRoot = path.join(repoRoot, 'src');

interface CoverageMiss {
  readonly file: string;
  readonly line: number;
  readonly snippet: string;
}

async function listSourceFiles(directory: string): Promise<readonly string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      files.push(...(await listSourceFiles(full)));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

const exportRegex =
  /^export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(class|function|interface|type|enum|const|let|var|namespace)\b/u;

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

async function probe(): Promise<readonly CoverageMiss[]> {
  const files = await listSourceFiles(sourceRoot);
  const misses: CoverageMiss[] = [];
  for (const file of files) {
    if (file.endsWith('.test.ts') || file.endsWith('.spec.ts')) continue;
    const text = await readFile(file, 'utf8');
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      if (!exportRegex.test(line)) continue;
      if (line.includes('export type {') || line.includes('export {')) continue;
      if (line.includes('// @internal') || line.includes('@internal')) continue;
      if (hasPrecedingDocComment(lines, i)) continue;
      misses.push({
        file: path.relative(repoRoot, file),
        line: i + 1,
        snippet: line.trim(),
      });
    }
  }
  return misses;
}

const misses = await probe();
if (misses.length > 0) {
  console.error(`docs:tsdoc — ${misses.length} undocumented public export(s):`);
  for (const miss of misses) {
    console.error(`  ${miss.file}:${miss.line}  ${miss.snippet}`);
  }
  process.exit(1);
}
console.log('docs:tsdoc — every public export carries a doc-comment.');
