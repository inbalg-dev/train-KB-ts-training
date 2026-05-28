/**
 * Root-cause analysis for a single spec-doc issue.
 *
 * Parses the §"Why / What (current state) / How / Strict mechanical acceptance
 * / Definition of done / Out of scope" blocks out of the issue body, plus the
 * `path:line` references that the issue cites. The orchestrator then reads
 * those locations from disk and packs them into a `ContextPack` for the
 * fixer / reflector.
 *
 * @file scripts/lib/issueClosure/rca.ts
 * @public
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { SpecIssue } from '../../dev/seedTsCleanCodeTickets.js';

import type { ContextPack, FileRef } from './types.js';

const SECTION_HEADERS = [
  '### Why',
  '### What (current state)',
  '### How',
  '### Coding standards',
  '### Strict mechanical acceptance',
  '### Definition of done',
  '### Out of scope',
] as const;
type SectionHeader = (typeof SECTION_HEADERS)[number];

/**
 * Split an issue body into its `### `-headed sections, keyed by header name.
 * Sections not present become empty strings.
 */
export function splitSections(body: string): Readonly<Record<SectionHeader, string>> {
  const out: Record<SectionHeader, string> = {
    '### Why': '',
    '### What (current state)': '',
    '### How': '',
    '### Coding standards': '',
    '### Strict mechanical acceptance': '',
    '### Definition of done': '',
    '### Out of scope': '',
  };
  const headerRe = /^### .+$/gm;
  const matches: { idx: number; header: string }[] = [];
  for (const m of body.matchAll(headerRe)) {
    matches.push({ idx: m.index, header: m[0].trimEnd() });
  }
  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    if (!cur) continue;
    const next = matches[i + 1];
    const start = cur.idx + cur.header.length;
    const end = next ? next.idx : body.length;
    const known = SECTION_HEADERS.find((h) => h === cur.header);
    if (known) out[known] = body.slice(start, end).trim();
  }
  return out;
}

const REF_RE =
  /`(?<path1>[^`\s]+\.[a-zA-Z0-9]+):(?<line1>\d+)(?:-\d+)?`|\b(?<path2>(?:src|tests|scripts|docs)\/[A-Za-z0-9_./-]+):(?<line2>\d+)\b/g;

/**
 * Parse `path:line` references out of a section. Tolerates the formats used
 * in this repo's spec docs:
 *   - inline backticked `` `src/foo.ts:123` `` (line range form `123-145` keeps `123`)
 *   - bare `src/foo.ts:123`
 *
 * NOTE: the inline-backticked form takes precedence and also matches the
 * common `[`src/foo.ts:111`](../../src/foo.ts)` markdown-link format because
 * the backticked text is always inside the link display.
 */
export function extractFileRefs(text: string): readonly FileRef[] {
  const refs = new Map<string, number>();
  for (const m of text.matchAll(REF_RE)) {
    const groups = m.groups ?? {};
    const path = groups['path1'] ?? groups['path2'];
    const lineStr = groups['line1'] ?? groups['line2'];
    if (!path || !lineStr) continue;
    const line = Number(lineStr);
    const key = `${path}:${String(line)}`;
    if (!refs.has(key)) refs.set(key, line);
  }
  return [...refs.entries()].map(([key, line]) => ({
    path: key.split(':').slice(0, -1).join(':'),
    line,
  }));
}

const CMD_RE = /(?<cmd>npm run [\w:-]+(?: -- [^\n`]+)?|tsx scripts\/[\w/.-]+|tests\/[\w/.-]+\.test\.ts)/g;

/** Extract every machine-runnable command / test path from the acceptance section. */
export function extractAcceptanceCommands(text: string): readonly string[] {
  const cmds = new Set<string>();
  for (const m of text.matchAll(CMD_RE)) {
    const cmd = (m.groups?.['cmd'] ?? '').trim();
    if (cmd.length > 0) cmds.add(cmd);
  }
  return [...cmds];
}

const PKG_RE = /(?:`(?<quoted>@?[a-zA-Z0-9._/-]+@\^?[\d.x]+)`)|(?:\bnpm i(?:nstall)?(?: -DE| -E)?\s+(?<line>[^\n`]+))/g;

/** Extract npm package names + versions named in the §"How" block. */
export function extractExternalPackages(howBlock: string): readonly string[] {
  const out = new Set<string>();
  for (const m of howBlock.matchAll(PKG_RE)) {
    const groups = m.groups ?? {};
    const quoted = groups['quoted'];
    const line = groups['line'];
    if (quoted) out.add(quoted);
    if (line) {
      for (const tok of line.split(/\s+/)) {
        if (/^@?[a-zA-Z0-9._/-]+@\^?[\d.x]+$/.test(tok)) out.add(tok);
      }
    }
  }
  return [...out];
}

/** Read ±10 lines around each ref, capped to first 4 KB per file. */
export function loadSnippets(refs: readonly FileRef[], repoRoot: string): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const ref of refs) {
    const abs = resolve(repoRoot, ref.path);
    if (!existsSync(abs)) {
      out[`${ref.path}:${ref.line}`] = '<file not found>';
      continue;
    }
    try {
      const text = readFileSync(abs, 'utf8');
      const lines = text.split('\n');
      const start = Math.max(0, ref.line - 11);
      const end = Math.min(lines.length, ref.line + 10);
      const snippet = lines
        .slice(start, end)
        .map((line, i) => `${start + i + 1} | ${line}`)
        .join('\n')
        .slice(0, 4096);
      out[`${ref.path}:${ref.line}`] = snippet;
    } catch (err) {
      out[`${ref.path}:${ref.line}`] = `<read error: ${(err as Error).message}>`;
    }
  }
  return out;
}

/**
 * Run the full RCA pass: parse the spec body, gather code snippets, return a
 * `ContextPack` ready for the planner.
 */
export function analyze(issue: SpecIssue, repoRoot: string): ContextPack {
  const sections = splitSections(issue.body);
  const whatBlock = sections['### What (current state)'];
  const whatRefs = extractFileRefs(whatBlock);
  const whatRefSnippets = loadSnippets(whatRefs, repoRoot);
  const howBlock = sections['### How'];
  const howSteps = howBlock
    .split(/\n(?=\d+\.\s)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const acceptanceCmds = extractAcceptanceCommands(sections['### Strict mechanical acceptance']);
  const dod = sections['### Definition of done']
    .split(/\n(?=- \[ \] )/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const outOfScope = sections['### Out of scope']
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const externalPackages = extractExternalPackages(howBlock);
  return {
    issue,
    id: issue.id,
    title: issue.title,
    why: sections['### Why'],
    whatBlock,
    whatRefs,
    whatRefSnippets,
    howSteps,
    acceptanceCmds,
    dod,
    outOfScope,
    research: issue.frontMatter.research,
    externalPackages,
  };
}
