/**
 * scripts/docs/generateScriptIndex.ts — generate docs/SCRIPTS.md.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const repoRoot = process.cwd();
const scriptsDir = join(repoRoot, 'scripts');

async function listScripts(directory: string): Promise<readonly string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listScripts(full)));
    else if (entry.isFile() && entry.name.endsWith('.ts')) files.push(full);
  }
  return files;
}

async function main(): Promise<void> {
  const files = await listScripts(scriptsDir);
  const rows = ['# Script Index', '', '| Script | Description |', '| ------ | ----------- |'];
  for (const file of [...files].sort((a, b) => a.localeCompare(b))) {
    const text = await readFile(file, 'utf8');
    const firstLine = text.split('\n').find((line) => line.includes('—')) ?? '/** script */';
    const description = firstLine
      .replace(/^\s*\*?\s*/u, '')
      .replace(/\*\/$/u, '')
      .trim();
    rows.push(`| \`${relative(repoRoot, file)}\` | ${description} |`);
  }
  await writeFile(join(repoRoot, 'docs/SCRIPTS.md'), `${rows.join('\n')}\n`);
  console.log(`wrote docs/SCRIPTS.md with ${files.length} script(s)`);
}

await main();
