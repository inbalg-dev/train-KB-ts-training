/**
 * scripts/docs/generateAdrIndex.ts — generate docs/adr/index.md.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const repoRoot = process.cwd();
const adrDir = path.join(repoRoot, 'docs/adr');

async function main(): Promise<void> {
  const entries = (await readdir(adrDir)).filter((entry) => /^\d{4}-.+\.md$/u.test(entry)).sort();
  const rows: string[] = ['# ADR Index', '', '| ADR | Title | Status |', '| --- | ----- | ------ |'];

  for (const entry of entries) {
    const text = await readFile(path.join(adrDir, entry), 'utf8');
    const title = /^# ADR \d+:\s*(.+)$/mu.exec(text)?.[1] ?? entry;
    const status = /^## Status\n\n(.+)$/mu.exec(text)?.[1] ?? 'Unknown';
    const number = entry.slice(0, 4);
    rows.push(`| [${number}](${entry}) | ${title} | ${status} |`);
  }

  await writeFile(path.join(adrDir, 'index.md'), `${rows.join('\n')}\n`);
  console.log(`wrote docs/adr/index.md with ${entries.length} ADR(s)`);
}

await main();
