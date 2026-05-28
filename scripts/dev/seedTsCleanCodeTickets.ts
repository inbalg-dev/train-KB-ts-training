#!/usr/bin/env tsx
/**
 * @file seedTsCleanCodeTickets.ts
 *
 * @remarks
 * Bulk-creates GitHub issues from one or more spec docs (e.g.
 * `docs/architecture/ts-clean-code-p0-tickets.md` and
 * `docs/architecture/ts-agent-capability-p0-tickets.md`).
 *
 * Sister to {@link ./seed-github-issues.ts}. The original parses table rows
 * out of `BACKLOG.md`; this one parses long-form `##` issue sections out of
 * the architecture spec docs so we can carry the full §4-template body
 * (Why / What / How / Mechanical acceptance / DoD / Out of scope) into
 * GitHub.
 *
 * Idempotent and resumable: a `scripts/.ts-clean-code-issue-cache.json` file
 * maps issue ID → GitHub issue number; re-runs skip already-created rows and
 * back-reference dependencies via `#NN`.
 *
 * @example
 * tsx scripts/seedTsCleanCodeTickets.ts \
 *   --repo Agentic-IT-Operations-RnD/va-op-alpha-ts \
 *   --spec-doc docs/architecture/ts-clean-code-p0-tickets.md \
 *   --spec-doc docs/architecture/ts-agent-capability-p0-tickets.md \
 *   --epic-title 'TS-EPIC-01 — Enterprise Agentic TypeScript Starter Kit — P0 sweep (Hygiene + Capability)' \
 *   --dry-run
 *
 * @public
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Front-matter parsed from the `> **Priority:** ...` blockquote. */
interface FrontMatter {
  readonly priority: string;
  readonly severity: string;
  readonly type: string;
  readonly areas: readonly string[];
  readonly epic: string;
  readonly capability?: string;
  readonly milestone: string;
  readonly research?: string;
}

/** A single issue parsed from a spec doc. */
export interface SpecIssue {
  /** Stable ID (e.g. `TS-P0-01`, `TS-CAP-P0-07`). */
  readonly id: string;
  /** Title text after the `[ID]` prefix. */
  readonly title: string;
  /** Source spec-doc path (relative to repo root) for the back-link. */
  readonly sourceDoc: string;
  /** Anchor under the source doc (lower-kebab of the heading). */
  readonly anchor: string;
  /** Parsed front-matter blockquote. */
  readonly frontMatter: FrontMatter;
  /** The full markdown body (everything after the front-matter blockquote, up to the next `## ` heading). */
  readonly body: string;
}

/** Local cache mapping issue ID → created GitHub issue number. */
type IssueCache = Record<string, number>;

/** CLI options after parsing. */
interface CliOptions {
  readonly repo: string;
  readonly specDocs: readonly string[];
  readonly cachePath: string;
  readonly filter: string | undefined;
  readonly epicTitle: string | undefined;
  readonly dryRun: boolean;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

/**
 * Parse the CLI arguments using {@link node:util.parseArgs}.
 *
 * @returns Validated {@link CliOptions} object.
 * @throws Error When `--repo` or `--spec-doc` is missing.
 */
export function parseCli(argv: readonly string[] = process.argv.slice(2)): CliOptions {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      repo: { type: 'string' },
      'spec-doc': { type: 'string', multiple: true },
      cache: { type: 'string', default: 'scripts/.ts-clean-code-issue-cache.json' },
      filter: { type: 'string' },
      'epic-title': { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
    strict: true,
  });
  if (!values.repo || !/^[\w.-]+\/[\w.-]+$/.test(values.repo)) {
    throw new Error('--repo must be supplied as <owner>/<name> (e.g. Agentic-IT-Operations-RnD/va-op-alpha-ts)');
  }
  const specDocs = values['spec-doc'] ?? [];
  if (specDocs.length === 0) {
    throw new Error('at least one --spec-doc <path> is required');
  }
  return {
    repo: values.repo,
    specDocs: specDocs.map((p) => resolve(p)),
    cachePath: resolve(values.cache),
    filter: values.filter,
    epicTitle: values['epic-title'],
    dryRun: values['dry-run'],
  };
}

// ---------------------------------------------------------------------------
// Spec-doc parsing
// ---------------------------------------------------------------------------

/** GitHub-flavored anchor slug for a heading line (mirrors GitHub's algorithm). */
export function slugify(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s/g, '-');
}

/** Parse one front-matter blockquote line (the `> **Priority:** ...` line). */
export function parseFrontMatter(line: string): FrontMatter {
  // Each piece is `**Key:** \`value\`` or `**Key:** plain text`, separated by ` · `.
  const pairs = new Map<string, string>();
  for (const segment of line.replace(/^>\s*/, '').split('·')) {
    const trimmed = segment.trim();
    const m = /^\*\*([A-Za-z][A-Za-z ]*?):\*\*\s*(.+)$/.exec(trimmed);
    if (!m) continue;
    const key = (m[1] ?? '').trim().toLowerCase();
    const value = (m[2] ?? '').trim();
    pairs.set(key, value);
  }
  const stripBackticks = (s: string | undefined): string => (s ?? '').replace(/`/g, '').trim();
  const priority = stripBackticks(pairs.get('priority'));
  const severity = stripBackticks(pairs.get('severity'));
  const type = stripBackticks(pairs.get('type'));
  const areasRaw = stripBackticks(pairs.get('area'));
  const areas = areasRaw
    .split('+')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const epic = stripBackticks(pairs.get('epic'));
  const capabilityRaw = pairs.get('capability');
  const capability = capabilityRaw ? stripBackticks(capabilityRaw) : undefined;
  const milestone = stripBackticks(pairs.get('milestone'));
  const research = pairs.get('research');
  if (
    priority.length === 0 ||
    severity.length === 0 ||
    type.length === 0 ||
    areas.length === 0 ||
    epic.length === 0 ||
    milestone.length === 0
  ) {
    throw new Error(`front-matter blockquote missing required key(s): "${line}"`);
  }
  const fm: FrontMatter = {
    priority,
    severity,
    type,
    areas,
    epic,
    milestone,
    ...(capability ? { capability } : {}),
    ...(research ? { research } : {}),
  };
  return fm;
}

/**
 * Parse every `## [ID] Title` issue section out of a spec-doc text.
 *
 * @param text - Full markdown content.
 * @param sourceDoc - Path (relative to repo root) of the source doc, for back-links.
 * @returns Ordered list of {@link SpecIssue}.
 */
export function parseSpecDoc(text: string, sourceDoc: string): readonly SpecIssue[] {
  const headingRe = /^## \[(?<id>[A-Z][A-Z0-9-]*)\] (?<title>.+?)\s*$/gm;
  const headings: { id: string; title: string; index: number; line: string }[] = [];
  for (const m of text.matchAll(headingRe)) {
    const id = m.groups?.['id'];
    const title = m.groups?.['title'];
    if (id === undefined || title === undefined) {
      throw new Error(`malformed issue heading: ${m[0]}`);
    }
    headings.push({ id, title: title.trim(), index: m.index, line: m[0] });
  }
  const issues: SpecIssue[] = [];
  for (let i = 0; i < headings.length; i += 1) {
    const cur = headings[i];
    if (!cur) continue;
    const next = headings[i + 1];
    const sectionStart = cur.index + cur.line.length;
    const sectionEnd = next ? next.index : text.length;
    const section = text.slice(sectionStart, sectionEnd).trimStart();
    // First non-empty non-whitespace chunk MUST be the front-matter blockquote.
    const fmMatch = /^>\s+.+$/m.exec(section);
    if (fmMatch?.index !== 0) {
      throw new Error(`issue ${cur.id}: expected front-matter blockquote immediately after heading`);
    }
    const fmLine = fmMatch[0];
    const frontMatter = parseFrontMatter(fmLine);
    const bodyStart = fmMatch.index + fmLine.length;
    const body = section.slice(bodyStart).trimStart();
    issues.push({
      id: cur.id,
      title: cur.title,
      sourceDoc,
      anchor: slugify(`${cur.id} ${cur.title}`),
      frontMatter,
      body,
    });
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Label derivation
// ---------------------------------------------------------------------------

/** Compute the full label set for a parsed spec issue. */
export function deriveLabels(issue: SpecIssue): readonly string[] {
  const set = new Set<string>();
  set.add(issue.frontMatter.priority);
  set.add(issue.frontMatter.severity);
  set.add(issue.frontMatter.type);
  for (const area of issue.frontMatter.areas) set.add(area);
  set.add(issue.frontMatter.epic);
  if (issue.frontMatter.capability) set.add(issue.frontMatter.capability);
  return [...set].sort();
}

// ---------------------------------------------------------------------------
// gh CLI helpers
// ---------------------------------------------------------------------------

/** Run a `gh` CLI command and return stdout. */
function gh(args: readonly string[]): string {
  return execFileSync('gh', [...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/** Ensure a milestone exists for the repo. Creates it if missing. */
function ensureMilestone(repo: string, title: string): void {
  const list = JSON.parse(gh(['api', `repos/${repo}/milestones?state=all&per_page=100`]) || '[]') as {
    title: string;
  }[];
  if (list.some((m) => m.title === title)) return;
  gh([
    'api',
    `repos/${repo}/milestones`,
    '-X',
    'POST',
    '-f',
    `title=${title}`,
    '-f',
    `description=Auto-created by seedTsCleanCodeTickets.ts from a spec doc`,
  ]);
}

/** Ensure every label exists in the repo. */
function ensureLabels(repo: string, labels: readonly string[]): void {
  const existing = new Set(
    (
      JSON.parse(gh(['api', `repos/${repo}/labels?per_page=100`]) || '[]') as {
        name: string;
      }[]
    ).map((l) => l.name),
  );
  for (const name of labels) {
    if (existing.has(name)) continue;
    const color = labelColor(name);
    try {
      gh([
        'api',
        `repos/${repo}/labels`,
        '-X',
        'POST',
        '-f',
        `name=${name}`,
        '-f',
        `color=${color}`,
        '-f',
        'description=auto-seeded from a TS-* spec doc',
      ]);
      existing.add(name);
    } catch {
      // race with parallel seeder run.
    }
  }
}

/** Stable color palette for known labels. */
function labelColor(name: string): string {
  const palette: Readonly<Record<string, string>> = {
    'priority:p0': 'D73A4A',
    'priority:p1': 'D93F0B',
    'priority:p2': 'FBCA04',
    'priority:p3': '0E8A16',
    'priority:p4': '1D76DB',
    'priority:p5': '5319E7',
    'severity:critical': 'B60205',
    'severity:high': 'D93F0B',
    'severity:medium': 'FBCA04',
    'severity:low': 'C2E0C6',
    'type:feature': '0052CC',
    'type:security': 'B60205',
    'type:upgrade': 'A2EEEF',
    'type:refactor': 'D4C5F9',
    'type:tests': 'C2E0C6',
    'type:docs': 'BFD4F2',
    'epic:typescript-clean-code': '5319E7',
    'capability:agent-platform': '0052CC',
  };
  return palette[name] ?? 'EDEDED';
}

// ---------------------------------------------------------------------------
// Issue body construction
// ---------------------------------------------------------------------------

/**
 * Build the full markdown body for a single GitHub issue.
 *
 * The original spec-doc body is preserved verbatim under a "Specification" header.
 * A header front-matter block is rendered above it for at-a-glance reading on
 * GitHub, plus a footer pointing back to the spec doc + epic + dependencies.
 *
 * @param issue - Parsed spec issue.
 * @param cache - Existing ID → GitHub-issue-number cache (used to render `Depends on #N`).
 * @returns Multiline markdown.
 */
export function renderIssueBody(issue: SpecIssue, cache: IssueCache): string {
  const labels = deriveLabels(issue);
  const fmLines: string[] = [
    `> Auto-generated from \`${issue.sourceDoc}\`. Edits flow plan → spec doc → issue (\`tsx scripts/seedTsCleanCodeTickets.ts\`), not the other way around.`,
    ``,
    `**Issue ID:** \`${issue.id}\``,
    `**Priority:** \`${issue.frontMatter.priority}\``,
    `**Severity:** \`${issue.frontMatter.severity}\``,
    `**Type:** \`${issue.frontMatter.type}\``,
    `**Area(s):** ${issue.frontMatter.areas.map((a) => `\`${a}\``).join(', ')}`,
    `**Epic:** \`${issue.frontMatter.epic}\``,
  ];
  if (issue.frontMatter.capability) {
    fmLines.push(`**Capability:** \`${issue.frontMatter.capability}\``);
  }
  fmLines.push(`**Milestone:** \`${issue.frontMatter.milestone}\``);
  if (issue.frontMatter.research) {
    fmLines.push(`**Research:** ${issue.frontMatter.research}`);
  }
  fmLines.push(`**Labels:** ${labels.map((l) => `\`${l}\``).join(', ')}`);
  fmLines.push(``);
  fmLines.push(`---`);
  fmLines.push(``);
  fmLines.push(`### Specification`);
  fmLines.push(``);
  fmLines.push(`Source: [\`${issue.sourceDoc}\`](../../${issue.sourceDoc}) (anchor: \`#${issue.anchor}\`).`);
  fmLines.push(``);
  fmLines.push(issue.body.trimEnd());
  fmLines.push(``);
  fmLines.push(`---`);
  fmLines.push(``);
  fmLines.push(`### Cross-references`);
  const idRe = /\bTS-(?:[A-Z0-9]+-)*\d{2}\b/g;
  const referenced = new Set<string>();
  for (const m of issue.body.matchAll(idRe)) {
    const id = m[0];
    if (id && id !== issue.id) referenced.add(id);
  }
  if (referenced.size === 0) {
    fmLines.push(`_No issue dependencies extracted._`);
  } else {
    for (const ref of [...referenced].sort()) {
      const num = cache[ref];
      fmLines.push(num ? `- ${ref} (#${num})` : `- ${ref} _(not yet seeded)_`);
    }
  }
  return fmLines.join('\n');
}

// ---------------------------------------------------------------------------
// Cache I/O
// ---------------------------------------------------------------------------

/** Load the local issue cache, returning an empty record if absent. */
function loadCache(path: string): IssueCache {
  if (!existsSync(path)) return {};
  return JSON.parse(readFileSync(path, 'utf8')) as IssueCache;
}

/** Persist the issue cache to disk, creating parent directories as needed. */
function saveCache(path: string, cache: IssueCache): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(cache, null, 2));
}

// ---------------------------------------------------------------------------
// Epic body rendering
// ---------------------------------------------------------------------------

/**
 * Render the tracking-epic body, listing every spec issue grouped by source doc.
 *
 * @param specDocs - Spec-doc paths in the order they were passed on the CLI.
 * @param issuesPerDoc - Parsed issues per doc.
 * @param cache - ID → GitHub-issue-number cache.
 * @returns Markdown body for the epic.
 */
export function renderEpicBody(
  specDocs: readonly string[],
  issuesPerDoc: ReadonlyMap<string, readonly SpecIssue[]>,
  cache: IssueCache,
): string {
  const lines: string[] = [
    `> Tracking epic for the *Enterprise Agentic TypeScript Starter Kit — P0 sweep (Hygiene + Capability)*.`,
    ``,
    `**Scope.** Two batches of P0 issues, all carrying \`priority:p0\` + \`severity:high\`:`,
    `1. **Hygiene (Batch A):** framework-neutral TypeScript clean-code + structure compliance, mapped onto the existing hexagonal layout. See \`docs/architecture/ts-clean-code-p0-tickets.md\`.`,
    `2. **Capability (Batch B):** enterprise-grade agent-platform capabilities (orchestration, reasoning, evaluation, memory, code-fix, safety, protocols, DX) grounded in six parallel Perplexity deep-research sessions. See \`docs/architecture/ts-agent-capability-p0-tickets.md\`.`,
    ``,
    `**Single source of truth.** Issue bodies are generated from the spec docs by \`scripts/seedTsCleanCodeTickets.ts\`. Edits flow plan → spec doc → issue, not the other way around.`,
    ``,
    `## Checklist`,
    ``,
  ];
  for (const docPath of specDocs) {
    const issues = issuesPerDoc.get(docPath) ?? [];
    if (issues.length === 0) continue;
    lines.push(`### ${relative(process.cwd(), docPath)}`);
    lines.push(``);
    for (const issue of issues) {
      const num = cache[issue.id];
      const ref = num ? `#${num}` : `_pending_`;
      lines.push(`- [ ] **${issue.id}** — ${issue.title} (${ref})`);
    }
    lines.push(``);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Entry point.
 *
 * @returns Exit code: 0 on success, 1 if any issue failed to create.
 */
function main(): number {
  const opts = parseCli();
  const cache = loadCache(opts.cachePath);

  // Parse every spec doc.
  const issuesPerDoc = new Map<string, readonly SpecIssue[]>();
  const allIssues: SpecIssue[] = [];
  for (const docPath of opts.specDocs) {
    if (!existsSync(docPath)) {
      throw new Error(`spec doc not found: ${docPath}`);
    }
    const text = readFileSync(docPath, 'utf8');
    const relPath = relative(process.cwd(), docPath);
    const parsed = parseSpecDoc(text, relPath);
    issuesPerDoc.set(docPath, parsed);
    allIssues.push(...parsed);
    console.log(`[seed] parsed ${parsed.length} issues from ${relPath}`);
  }

  const filterRe = opts.filter ? new RegExp(opts.filter) : undefined;
  const filtered = filterRe ? allIssues.filter((i) => filterRe.test(i.id)) : allIssues;
  console.log(`[seed] total issues: parsed=${allIssues.length} filtered=${filtered.length}`);

  if (!opts.dryRun) {
    const allLabels = new Set<string>();
    for (const issue of allIssues) for (const l of deriveLabels(issue)) allLabels.add(l);
    ensureLabels(opts.repo, [...allLabels].sort());
    const milestones = new Set(filtered.map((i) => i.frontMatter.milestone).filter((m) => m.length > 0));
    for (const m of milestones) ensureMilestone(opts.repo, m);
  }

  let failures = 0;
  for (const issue of filtered) {
    if (cache[issue.id]) {
      console.log(`[seed] skip ${issue.id} (already #${cache[issue.id]})`);
      continue;
    }
    const title = `[${issue.id}] ${issue.title}`.slice(0, 256);
    const body = renderIssueBody(issue, cache);
    const labels = deriveLabels(issue);

    if (opts.dryRun) {
      console.log(`[dry-run] would create: ${title}`);
      console.log(`           labels=${labels.join(',')}`);
      console.log(`           milestone=${issue.frontMatter.milestone}`);
      console.log(`           body length=${body.length} chars`);
      continue;
    }
    try {
      const url = gh([
        'issue',
        'create',
        '--repo',
        opts.repo,
        '--title',
        title,
        '--body',
        body,
        '--label',
        labels.join(','),
        '--milestone',
        issue.frontMatter.milestone,
      ]);
      const numStr = url.split('/').pop() ?? '';
      const num = Number(numStr);
      if (!Number.isFinite(num) || num <= 0) {
        throw new Error(`could not parse issue number from gh output: ${url}`);
      }
      cache[issue.id] = num;
      saveCache(opts.cachePath, cache);
      console.log(`[seed] created ${issue.id} → #${num} ${url}`);
    } catch (err) {
      failures += 1;
      console.error(`[seed] FAILED ${issue.id}: ${(err as Error).message}`);
    }
  }

  // Optionally create / update the tracking epic.
  if (opts.epicTitle) {
    const epicId = /\b(TS-EPIC-\d+)\b/.exec(opts.epicTitle)?.[1] ?? 'TS-EPIC-01';
    const epicTitle = opts.epicTitle.startsWith('[')
      ? opts.epicTitle
      : `[${epicId}] ${opts.epicTitle.replace(`${epicId} — `, '')}`.slice(0, 256);
    const body = renderEpicBody(opts.specDocs, issuesPerDoc, cache);
    const labels = ['priority:p0', 'severity:high', 'type:feature', 'epic:typescript-clean-code'];
    if (opts.dryRun) {
      console.log(`[dry-run] would create epic: ${epicTitle}`);
      console.log(`           labels=${labels.join(',')}`);
      console.log(`           body length=${body.length} chars`);
    } else if (cache[epicId]) {
      try {
        gh(['issue', 'edit', String(cache[epicId]), '--repo', opts.repo, '--body', body]);
        console.log(`[seed] refreshed epic ${epicId} → #${cache[epicId]}`);
      } catch (err) {
        failures += 1;
        console.error(`[seed] FAILED epic refresh ${epicId}: ${(err as Error).message}`);
      }
    } else {
      try {
        const url = gh([
          'issue',
          'create',
          '--repo',
          opts.repo,
          '--title',
          epicTitle,
          '--body',
          body,
          '--label',
          labels.join(','),
        ]);
        const numStr = url.split('/').pop() ?? '';
        const num = Number(numStr);
        if (!Number.isFinite(num) || num <= 0) {
          throw new Error(`could not parse issue number from gh output: ${url}`);
        }
        cache[epicId] = num;
        saveCache(opts.cachePath, cache);
        console.log(`[seed] created epic ${epicId} → #${num} ${url}`);
      } catch (err) {
        failures += 1;
        console.error(`[seed] FAILED epic creation: ${(err as Error).message}`);
      }
    }
  }

  console.log(`[seed] complete. failures=${failures}`);
  return failures === 0 ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main());
}
