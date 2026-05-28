#!/usr/bin/env tsx
/**
 * @file seed-github-issues.ts
 *
 * @remarks
 * Bulk-creates GitHub issues from `BACKLOG.md` via the `gh` CLI.
 *
 * Idempotent and resumable. Reads `BACKLOG.md`, extracts every backlog row of
 * the form `| **P{N}-{NN}** | <title> | <milestone> | <area> | <deps> | <refs> | <acceptance> |`,
 * and for each row creates one GitHub issue with:
 *
 *   - Title:    `[P{N}-{NN}] <title>` (truncated to 256 chars)
 *   - Body:     markdown with priority / milestone / area / depends-on / plan-refs / acceptance
 *   - Labels:   `priority:p{N}`, `severity:*` (derived), `area:*` (derived from area cell)
 *   - Milestone: the cell value (created on the fly if it doesn't exist)
 *
 * After each successful create, the backlog ID → GitHub issue number mapping is
 * persisted to `scripts/.issue-cache.json` so re-runs skip already-created issues.
 *
 * @example
 * tsx scripts/seed-github-issues.ts \
 *   --repo Agentic-IT-Operations-RnD/va-op-alpha-ts \
 *   --backlog BACKLOG.md \
 *   --priority P0 \
 *   --dry-run
 *
 * @public
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A single backlog row parsed out of `BACKLOG.md`. */
interface BacklogRow {
  /** e.g. `P0-01`. */
  readonly id: string;
  /** Human-readable title (the `Title` cell). */
  readonly title: string;
  /** Milestone string (`v0.1.0-alpha.1`, `v1.0.0`, ...). */
  readonly milestone: string;
  /** Free-text area cell — split on `/` and `,` to derive `area:*` labels. */
  readonly area: string;
  /** Free-text depends-on cell. May be `—` or `P0-01, P0-04`. */
  readonly deps: string;
  /** Free-text plan-refs cell. */
  readonly refs: string;
  /** Mechanical acceptance string (final cell). */
  readonly acceptance: string;
}

/** Local cache mapping backlog ID → created GitHub issue number. */
type IssueCache = Record<string, number>;

/** CLI options after parsing. */
interface CliOptions {
  readonly repo: string;
  readonly backlogPath: string;
  readonly cachePath: string;
  readonly priorityFilter: string | undefined;
  readonly milestoneFilter: string | undefined;
  readonly dryRun: boolean;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

/**
 * Parse the CLI arguments using {@link node:util.parseArgs}.
 *
 * @returns Validated {@link CliOptions} object.
 * @throws Error When `--repo` is missing or invalid.
 */
function parseCli(): CliOptions {
  const { values } = parseArgs({
    options: {
      repo: { type: 'string' },
      backlog: { type: 'string', default: 'BACKLOG.md' },
      cache: { type: 'string', default: 'scripts/.issue-cache.json' },
      priority: { type: 'string' },
      milestone: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
    strict: true,
  });
  if (!values.repo || !/^[\w.-]+\/[\w.-]+$/.test(values.repo)) {
    throw new Error('--repo must be supplied as <owner>/<name> (e.g. Agentic-IT-Operations-RnD/va-op-alpha-ts)');
  }
  return {
    repo: values.repo,
    backlogPath: resolve(values.backlog),
    cachePath: resolve(values.cache),
    priorityFilter: values.priority,
    milestoneFilter: values.milestone,
    dryRun: values['dry-run'],
  };
}

// ---------------------------------------------------------------------------
// Backlog parsing
// ---------------------------------------------------------------------------

/**
 * Extract every backlog row from `BACKLOG.md`.
 *
 * The regex matches a Markdown table row whose first cell wraps the issue ID in
 * `**…**`. Cells are split on the literal `|` separator after stripping the
 * leading and trailing `|`.
 *
 * @param markdown - Full text of `BACKLOG.md`.
 * @returns Ordered list of {@link BacklogRow}; insertion order = file order.
 */
function parseBacklog(markdown: string): readonly BacklogRow[] {
  const rowRe = /^\| \*\*(P\d-\d+)\*\* \|(.+)\|\s*$/gm;
  const rows: BacklogRow[] = [];
  for (const match of markdown.matchAll(rowRe)) {
    const id = match[1];
    const tailRaw = match[2];
    if (id === undefined || tailRaw === undefined) continue;
    const tail = tailRaw.trimStart();
    const cells = splitMarkdownRow(tail);
    if (cells.length < 6) continue;
    const [title, milestone, area, deps, refs, ...acceptanceParts] = cells;
    if (
      title === undefined ||
      milestone === undefined ||
      area === undefined ||
      deps === undefined ||
      refs === undefined
    )
      continue;
    rows.push({
      id,
      title: title.trim(),
      milestone: milestone.trim(),
      area: area.trim(),
      deps: deps.trim(),
      refs: refs.trim(),
      acceptance: acceptanceParts.join(' | ').trim(),
    });
  }
  return rows;
}

/**
 * Split a Markdown table row into its cells, treating an escaped pipe (`\|`) as
 * literal content rather than a separator.
 *
 * @param row - The row text after stripping leading and trailing `|`.
 * @returns Trimmed cell contents in document order.
 */
function splitMarkdownRow(row: string): readonly string[] {
  // Replace escaped pipes with a sentinel, split, then restore.
  const SENTINEL = '\x00ESCPIPE\x00';
  const protectedRow = row.replace(/\\\|/g, SENTINEL);
  return protectedRow.split('|').map((cell) => cell.replace(new RegExp(SENTINEL, 'g'), '|').trim());
}

// ---------------------------------------------------------------------------
// Label derivation
// ---------------------------------------------------------------------------

/** Static area-token → `area:*` label map. */
const AREA_LABEL_MAP: Readonly<Record<string, string>> = {
  foundation: 'area:foundation',
  configs: 'area:foundation',
  schemas: 'area:foundation',
  contracts: 'area:agent-core',
  domain: 'area:agent-core',
  ports: 'area:agent-core',
  application: 'area:agent-core',
  adapters: 'area:agent-core',
  sandbox: 'area:sandbox',
  memory: 'area:memory',
  artifacts: 'area:artifacts',
  protocols: 'area:protocols',
  controllers: 'area:protocols',
  runtime: 'area:runtime',
  policy: 'area:policy-auth',
  audit: 'area:policy-auth',
  rca: 'area:rca-codefix',
  certification: 'area:certification',
  sdk: 'area:sdk',
  tests: 'area:tests',
  ci: 'area:ci',
  aws: 'area:ci',
  release: 'area:ci',
  observability: 'area:observability',
  llm: 'area:observability',
  perf: 'area:tests',
  docs: 'area:docs',
  compliance: 'area:docs',
  oss: 'area:oss-template',
  'oss-template': 'area:oss-template',
  ops: 'area:runtime',
  security: 'area:policy-auth',
  quality: 'area:tests',
  'supply-chain': 'area:supply-chain',
};

/** Heuristic severity from area / refs cells. */
function deriveSeverity(area: string, refs: string): 'critical' | 'high' | 'medium' | 'low' {
  const text = `${area} ${refs}`.toLowerCase();
  if (/security|audit|tenant|secret|sandbox|supply-chain|rca/.test(text)) return 'critical';
  if (/runtime|policy|memory|adapter|protocol|controller/.test(text)) return 'high';
  if (/test|docs|ci/.test(text)) return 'medium';
  return 'low';
}

/**
 * Derive every label for a row.
 *
 * @param row - Backlog row.
 * @returns Sorted, de-duplicated label list.
 */
function deriveLabels(row: BacklogRow): readonly string[] {
  const set = new Set<string>();
  set.add(`priority:${(row.id.split('-')[0] ?? 'unknown').toLowerCase()}`);
  set.add(`severity:${deriveSeverity(row.area, row.refs)}`);
  for (const tok of row.area.toLowerCase().split(/[\s/,]+/)) {
    const label = AREA_LABEL_MAP[tok];
    if (label) set.add(label);
  }
  // Type label: heuristic
  const titleLower = row.title.toLowerCase();
  if (/upgrade|bump|migrate/.test(titleLower)) set.add('type:upgrade');
  else if (/refactor|rename|simplify/.test(titleLower)) set.add('type:refactor');
  else if (/test|contract test/.test(titleLower)) set.add('type:tests');
  else if (/^docs|readme|adr|companion/i.test(row.title)) set.add('type:docs');
  else if (/security|cve|secret|sandbox|gitleaks/.test(titleLower)) set.add('type:security');
  else set.add('type:feature');
  return [...set].sort();
}

// ---------------------------------------------------------------------------
// gh CLI helpers
// ---------------------------------------------------------------------------

/**
 * Run a `gh` CLI command and return stdout as a string.
 *
 * @param args - Argument list (excluding the leading `gh`).
 * @returns Trimmed stdout.
 * @throws Error When the underlying process exits non-zero.
 */
function gh(args: readonly string[]): string {
  return execFileSync('gh', [...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/**
 * Ensure the given milestone exists for the repo. Creates it if missing.
 *
 * @param repo - `<owner>/<name>` slug.
 * @param title - Milestone title.
 */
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
    `description=Auto-created by seed-github-issues.ts from BACKLOG.md`,
  ]);
}

/**
 * Ensure every label exists in the repo. No-op for already-existing labels.
 *
 * @param repo - `<owner>/<name>` slug.
 * @param labels - Sorted label list.
 */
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
        'description=auto-seeded from BACKLOG.md',
      ]);
      existing.add(name);
    } catch {
      // already exists — race with another seeder run.
    }
  }
}

/**
 * Default color for a generated label. Falls back to neutral grey.
 *
 * @param name - Label name (e.g. `priority:p0`).
 * @returns Six-digit hex color, no leading `#`.
 */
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
  };
  return palette[name] ?? 'EDEDED';
}

// ---------------------------------------------------------------------------
// Issue body construction
// ---------------------------------------------------------------------------

/**
 * Build the markdown body for a single GitHub issue.
 *
 * @param row - Backlog row.
 * @param cache - Existing ID → issue-number cache to render `Depends on #N` links.
 * @returns Multiline markdown string.
 */
function renderIssueBody(row: BacklogRow, cache: IssueCache): string {
  const labels = deriveLabels(row).join(', ');
  const depsLines =
    row.deps === '—' || row.deps === ''
      ? '_No dependencies._'
      : row.deps
          .split(/[,\s]+/)
          .filter(Boolean)
          .map((dep) => {
            const num = cache[dep];
            return num ? `- Depends on **${dep}** (#${num})` : `- Depends on **${dep}** _(not yet seeded)_`;
          })
          .join('\n');
  return [
    `> Auto-generated from \`BACKLOG.md\`. Edits should flow plan → backlog → issue (\`npm run backlog:sync\`), not the other way around.`,
    ``,
    `**Backlog ID:** \`${row.id}\``,
    `**Priority:** \`${row.id.split('-')[0]}\``,
    `**Milestone:** \`${row.milestone}\``,
    `**Owner area:** ${row.area}`,
    `**Labels:** ${labels}`,
    ``,
    `### Plan references`,
    row.refs,
    ``,
    `### Dependencies`,
    depsLines,
    ``,
    `### Mechanical acceptance`,
    `> ${row.acceptance}`,
    ``,
    `### Definition of done`,
    `- [ ] Implementation lands behind a PR titled \`feat(<scope>): <subject> (closes ${row.id})\` per Conventional Commits.`,
    `- [ ] Mechanical acceptance above passes on \`main\`.`,
    `- [ ] Plan refs above remain consistent (no orphaned cross-references in \`implementation_andrules.md\`).`,
    `- [ ] If this issue closes a security finding (S-*) or a critical version pin (C-*), \`docs/adr/\` carries the matching ADR.`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Cache I/O
// ---------------------------------------------------------------------------

/**
 * Load the local issue cache, returning an empty record if absent.
 *
 * @param path - Cache file path.
 * @returns Existing {@link IssueCache} (or empty).
 */
function loadCache(path: string): IssueCache {
  if (!existsSync(path)) return {};
  return JSON.parse(readFileSync(path, 'utf8')) as IssueCache;
}

/**
 * Persist the issue cache to disk, creating parent directories as needed.
 *
 * @param path - Cache file path.
 * @param cache - Cache contents.
 */
function saveCache(path: string, cache: IssueCache): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(cache, null, 2));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Entry point.
 *
 * @returns Exit code: 0 = success, 1 = at least one issue failed to create.
 * @throws Error If `BACKLOG.md` is missing or `--repo` is not supplied.
 */
function main(): number {
  const opts = parseCli();
  if (!existsSync(opts.backlogPath)) {
    throw new Error(`Backlog file not found: ${opts.backlogPath}`);
  }
  const rows = parseBacklog(readFileSync(opts.backlogPath, 'utf8'));
  const cache = loadCache(opts.cachePath);
  const filtered = rows.filter((r) => {
    if (opts.priorityFilter && !r.id.startsWith(opts.priorityFilter)) return false;
    if (opts.milestoneFilter && r.milestone !== opts.milestoneFilter) return false;
    return true;
  });
  console.log(`[seed] backlog rows: total=${rows.length} filtered=${filtered.length}`);

  if (!opts.dryRun) {
    const allLabels = new Set<string>();
    for (const r of rows) for (const l of deriveLabels(r)) allLabels.add(l);
    ensureLabels(opts.repo, [...allLabels].sort());
    const milestones = new Set(filtered.map((r) => r.milestone).filter(Boolean));
    for (const m of milestones) ensureMilestone(opts.repo, m);
  }

  let failures = 0;
  for (const row of filtered) {
    if (cache[row.id]) {
      console.log(`[seed] skip ${row.id} (already #${cache[row.id]})`);
      continue;
    }
    const title = `[${row.id}] ${row.title}`.slice(0, 256);
    const body = renderIssueBody(row, cache);
    const labels = deriveLabels(row);

    if (opts.dryRun) {
      console.log(`[dry-run] would create: ${title}`);
      console.log(`           labels=${labels.join(',')}`);
      console.log(`           milestone=${row.milestone}`);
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
        row.milestone,
      ]);
      const num = Number(url.split('/').pop());
      cache[row.id] = num;
      saveCache(opts.cachePath, cache);
      console.log(`[seed] created ${row.id} → #${num} ${url}`);
    } catch (err) {
      failures += 1;
      console.error(`[seed] FAILED ${row.id}: ${(err as Error).message}`);
    }
  }
  console.log(`[seed] complete. failures=${failures}`);
  return failures === 0 ? 0 : 1;
}

process.exit(main());
