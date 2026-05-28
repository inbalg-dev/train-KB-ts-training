#!/usr/bin/env tsx
/**
 * Autonomous issue-closure loop entry point.
 *
 * Drives every spec-doc issue (24 hygiene `TS-P0-*` + 20 capability `TS-CAP-P0-*`)
 * through the lifecycle defined in `docs/architecture/issue-closure-loop.md`:
 *
 *   pending → rca-running → grounding → fixing → testing → reflecting →
 *   { pr-open + awaiting-review }  | retry  | needs-human-review
 *
 * Resumable, idempotent, dry-runnable, budget-bounded. Never auto-merges.
 *
 * @file scripts/runIssueClosureLoop.ts
 * @public
 *
 * @example
 * tsx scripts/runIssueClosureLoop.ts --dry-run \
 *   --spec-doc docs/architecture/ts-clean-code-p0-tickets.md \
 *   --spec-doc docs/architecture/ts-agent-capability-p0-tickets.md \
 *   --repo Agentic-IT-Operations-RnD/va-op-alpha-ts
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { parseSpecDoc, type SpecIssue } from './seedTsCleanCodeTickets.js';

import {
  BASELINE_GATES,
  CURSOR_CLI_RUNNER,
  DEFAULT_CACHE_PATH,
  DRY_RUN_COMMAND_RUNNER,
  DRY_RUN_RUNNER,
  GH_CLI_BRIDGE,
  NULL_PERPLEXITY_CLIENT,
  PASS_THROUGH_JUDGE,
  SHELL_COMMAND_RUNNER,
  analyze,
  buildGraph,
  commit,
  ensureBranch,
  failingGates,
  formatGateMatrix,
  ground,
  initialState,
  loadCache,
  loadIssueNumberCache,
  nextUnblocked,
  plan,
  reflect,
  renderPrBody,
  runGates,
  topoSort,
  transition,
  writeState,
  type BudgetController,
  type ClosureCache,
  type CommandRunner,
  type FixOutcome,
  type FixerRunner,
  type GateReport,
  type GithubBridge,
  type IssueState,
  type LlmJudge,
  type OrchestratorOptions,
  type PerplexityClient,
} from '../lib/issueClosure/index.js';

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

interface CliFlags {
  readonly repo: string;
  readonly specDocs: readonly string[];
  readonly cachePath: string;
  readonly issueNumberCachePath: string;
  readonly executionLogPath: string;
  readonly maxIssues: number;
  readonly maxPerplexityCalls: number;
  readonly maxLlmTokens: number;
  readonly perIssueTimeoutMs: number;
  readonly budgetUsd: number;
  readonly filter: RegExp | undefined;
  readonly singleIssue: string | undefined;
  readonly dryRun: boolean;
  readonly forceResearch: boolean;
  readonly maxRetries: number;
  readonly force: boolean;
}

export function parseCli(argv: readonly string[] = process.argv.slice(2)): CliFlags {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      repo: { type: 'string' },
      'spec-doc': { type: 'string', multiple: true },
      cache: { type: 'string', default: DEFAULT_CACHE_PATH },
      'issue-number-cache': { type: 'string', default: 'scripts/.ts-clean-code-issue-cache.json' },
      'execution-log': { type: 'string', default: 'EXECUTION_LOG.md' },
      'max-issues': { type: 'string', default: 'Infinity' },
      'max-perplexity-calls': { type: 'string', default: '25' },
      'max-llm-tokens': { type: 'string', default: '2000000' },
      'per-issue-timeout-ms': { type: 'string', default: '1800000' },
      'budget-usd': { type: 'string', default: '25.00' },
      filter: { type: 'string' },
      issue: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      research: { type: 'boolean', default: false },
      'max-retries': { type: 'string', default: '3' },
      force: { type: 'boolean', default: false },
    },
    strict: true,
  });
  if (!values.repo || !/^[\w.-]+\/[\w.-]+$/.test(values.repo)) {
    throw new Error('--repo <owner>/<name> is required');
  }
  const specDocs = (values['spec-doc'] ?? []).map((p) => resolve(p));
  if (specDocs.length === 0) {
    throw new Error('at least one --spec-doc <path> is required');
  }
  const maxIssuesRaw = values['max-issues'];
  const maxIssues = maxIssuesRaw === 'Infinity' ? Number.POSITIVE_INFINITY : Number(maxIssuesRaw);
  return {
    repo: values.repo,
    specDocs,
    cachePath: resolve(values.cache),
    issueNumberCachePath: resolve(values['issue-number-cache']),
    executionLogPath: resolve(values['execution-log']),
    maxIssues,
    maxPerplexityCalls: Number(values['max-perplexity-calls']),
    maxLlmTokens: Number(values['max-llm-tokens']),
    perIssueTimeoutMs: Number(values['per-issue-timeout-ms']),
    budgetUsd: Number(values['budget-usd']),
    filter: values.filter ? new RegExp(values.filter) : undefined,
    singleIssue: values.issue,
    dryRun: values['dry-run'],
    forceResearch: values.research,
    maxRetries: Number(values['max-retries']),
    force: values.force,
  };
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

/** Adapter bag injected into the lifecycle so tests can swap any of it. */
export interface OrchestratorDeps {
  readonly perplexity: PerplexityClient;
  readonly fixer: FixerRunner;
  readonly commands: CommandRunner;
  readonly judge: LlmJudge;
  readonly github: GithubBridge;
  readonly nowIso: () => string;
}

/** Default deps for live runs (Perplexity not auto-wired here — kept null). */
export function defaultDeps(): OrchestratorDeps {
  return {
    perplexity: NULL_PERPLEXITY_CLIENT,
    fixer: CURSOR_CLI_RUNNER,
    commands: SHELL_COMMAND_RUNNER,
    judge: PASS_THROUGH_JUDGE,
    github: GH_CLI_BRIDGE,
    nowIso: () => new Date().toISOString(),
  };
}

/** Fully deterministic deps for `--dry-run`. */
export function dryRunDeps(): OrchestratorDeps {
  return {
    perplexity: NULL_PERPLEXITY_CLIENT,
    fixer: DRY_RUN_RUNNER,
    commands: DRY_RUN_COMMAND_RUNNER,
    judge: PASS_THROUGH_JUDGE,
    github: createDryRunGithubBridge(),
    nowIso: () => '1970-01-01T00:00:00.000Z',
  };
}

function createDryRunGithubBridge(): GithubBridge {
  return {
    ensurePr: (input) =>
      Promise.resolve({
        url: `https://example.invalid/${input.repo}/pull/0`,
        number: 0,
        created: true,
      }),
    commentOnIssue: () => Promise.resolve(),
    addLabelsToIssue: () => Promise.resolve(),
    pushBranch: () => Promise.resolve(),
  };
}

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------

function newBudget(opts: OrchestratorOptions): BudgetController {
  return {
    remainingPerplexityCalls: opts.maxPerplexityCalls,
    remainingLlmTokens: opts.maxLlmTokens,
    remainingUsd: opts.budgetUsd,
    chargedEvents: [],
  };
}

function budgetExhausted(budget: BudgetController): boolean {
  return budget.remainingUsd <= 0 || budget.remainingLlmTokens <= 0;
}

// ---------------------------------------------------------------------------
// Lifecycle (one issue, end-to-end)
// ---------------------------------------------------------------------------

interface LifecycleInput {
  readonly issue: SpecIssue;
  readonly state: IssueState;
  readonly githubIssueNumber: number | undefined;
  readonly options: OrchestratorOptions;
  readonly deps: OrchestratorDeps;
  readonly budget: BudgetController;
  readonly cachePath: string;
  readonly executionLogPath: string;
  readonly cache: ClosureCache;
}

interface LifecycleOutput {
  readonly nextCache: ClosureCache;
  readonly finalState: IssueState;
  readonly logLines: readonly string[];
}

/** Per-issue lifecycle: rca → grounding → fixing → testing → reflecting → pr-open. */
export async function runLifecycle(input: LifecycleInput): Promise<LifecycleOutput> {
  const { issue, options, deps, budget } = input;
  const logLines: string[] = [];
  const append = (line: string): void => {
    logLines.push(line);
  };
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, options.perIssueTimeoutMs);

  let cache = input.cache;
  let state = input.state;
  const persist = (next: IssueState): void => {
    state = next;
    cache = writeState(input.cachePath, cache, state);
  };

  try {
    persist(transition(state, 'rca-running', { attempts: state.attempts + 1 }));
    const ctx = analyze(issue, options.repoRoot);
    if (ctx.acceptanceCmds.length === 0) {
      persist(
        transition(state, 'needs-human-review', {
          lastError: 'spec-doc has no parseable Strict mechanical acceptance section',
        }),
      );
      append(`[${issue.id}] needs-human-review (no mechanical acceptance)`);
      return { nextCache: cache, finalState: state, logLines };
    }

    persist(transition(state, 'grounding'));
    const grounding = await ground(ctx, budget, deps.perplexity, {
      forceResearch: options.forceResearch,
    });
    persist(transition(state, 'grounding', { grounding }));
    append(`[${issue.id}] grounding mode=${grounding.mode} cost=$${grounding.costUsd.toFixed(4)}`);

    const planResult = plan(ctx, grounding, []);
    persist(transition(state, 'fixing', { branch: planResult.branchName }));
    if (!options.dryRun) ensureBranch(options.repoRoot, planResult.branchName);
    let outcome: FixOutcome = await deps.fixer.run(planResult, {
      repoRoot: options.repoRoot,
      signal: controller.signal,
    });
    if (!options.dryRun) {
      const sha = commit(options.repoRoot, outcome, planResult.prTitle);
      outcome = { ...outcome, commitSha: sha };
    }
    append(
      `[${issue.id}] fixed branch=${outcome.branch} modified=${String(outcome.modified.length)} created=${String(outcome.created.length)} exit=${String(outcome.exitCode)}`,
    );

    persist(transition(state, 'testing'));
    const gates = await runGates(planResult, {
      runner: deps.commands,
      cwd: options.repoRoot,
      signal: controller.signal,
      timeoutMsPerCmd: Math.min(options.perIssueTimeoutMs, 600_000),
    });
    persist(transition(state, 'testing', { gates }));
    append(`[${issue.id}] gates: ${summarizeGates(gates)}`);

    persist(transition(state, 'reflecting'));
    const verdict = await reflect(ctx, outcome, gates, deps.judge, budget, controller.signal);
    persist(transition(state, 'reflecting', { reflection: verdict }));
    append(`[${issue.id}] reflection approve=${String(verdict.approve)} severity=${verdict.severity}`);

    if (!verdict.approve && state.attempts < options.maxRetries) {
      persist(transition(state, 'pending', { lastError: verdict.reasons.join('; ') }));
      append(`[${issue.id}] retry queued (attempt ${String(state.attempts)} / ${String(options.maxRetries)})`);
      return { nextCache: cache, finalState: state, logLines };
    }

    if (!verdict.approve) {
      persist(
        transition(state, 'needs-human-review', {
          lastError: verdict.reasons.join('; '),
        }),
      );
      append(`[${issue.id}] needs-human-review after ${String(state.attempts)} attempts`);
      if (input.githubIssueNumber !== undefined && !options.dryRun) {
        await deps.github.addLabelsToIssue(options.repoSlug, input.githubIssueNumber, ['needs-human-review']);
      }
      return { nextCache: cache, finalState: state, logLines };
    }

    if (!options.dryRun) await deps.github.pushBranch(options.repoRoot, outcome.branch);
    const prBody = renderPrBody({
      ctx,
      outcome,
      gates,
      verdict,
      issueNumber: input.githubIssueNumber,
      attempts: state.attempts,
      ...(grounding.performed ? { perplexitySummary: grounding.summary } : {}),
    });
    const pr = await deps.github.ensurePr({
      repo: options.repoSlug,
      repoRoot: options.repoRoot,
      branch: outcome.branch,
      title: planResult.prTitle,
      body: prBody,
      draft: true,
      labels: ['needs-human-review', 'auto-closure'],
    });
    persist(transition(state, 'pr-open', { prNumber: pr.number }));
    if (input.githubIssueNumber !== undefined && !options.dryRun) {
      await deps.github.commentOnIssue(
        options.repoSlug,
        input.githubIssueNumber,
        `Autonomous closure attempt: PR ${pr.url} (draft, awaiting human review).`,
      );
    }
    persist(transition(state, 'awaiting-review', { prNumber: pr.number }));
    append(`[${issue.id}] CLOSED-AS-DRAFT-PR ${pr.url}`);
    return { nextCache: cache, finalState: state, logLines };
  } catch (err) {
    persist(
      transition(state, 'needs-human-review', {
        lastError: (err as Error).message,
      }),
    );
    append(`[${issue.id}] FAILED ${(err as Error).message}`);
    return { nextCache: cache, finalState: state, logLines };
  } finally {
    clearTimeout(timeout);
  }
}

function summarizeGates(gates: readonly GateReport[]): string {
  if (gates.length === 0) return '<none>';
  return gates.map((g) => `${shortCmd(g.command)}=${g.passed ? 'PASS' : 'FAIL'}`).join(' ');
}

function shortCmd(cmd: string): string {
  return cmd
    .replace(/^npm run\s+/, '')
    .replace(/^tsx\s+/, '')
    .slice(0, 40);
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

interface LoopOutcome {
  readonly attempted: number;
  readonly closedAsDraft: number;
  readonly needsHuman: number;
  readonly retried: number;
  readonly skipped: number;
  readonly cache: ClosureCache;
}

/** End-to-end orchestrator. Pure function of (options, deps) — testable. */
export async function runLoop(options: OrchestratorOptions, deps: OrchestratorDeps): Promise<LoopOutcome> {
  const issues: SpecIssue[] = [];
  for (const docPath of options.specDocs) {
    if (!existsSync(docPath)) throw new Error(`spec doc not found: ${docPath}`);
    const text = readFileSync(docPath, 'utf8');
    issues.push(...parseSpecDoc(text, relativeForLog(docPath, options.repoRoot)));
  }
  const filterRe = options.filter;
  const filtered = filterRe ? issues.filter((i) => filterRe.test(i.id)) : issues;
  const targetIssues = options.singleIssue ? filtered.filter((i) => i.id === options.singleIssue) : filtered;
  if (targetIssues.length === 0) {
    console.log('[close-loop] no issues match filter; nothing to do');
    return { attempted: 0, closedAsDraft: 0, needsHuman: 0, retried: 0, skipped: 0, cache: {} };
  }
  const graph = buildGraph(targetIssues);
  const order = topoSort(graph);
  let cache = loadCache(options.cachePath);
  for (const id of order) {
    if (!cache[id]) cache = writeState(options.cachePath, cache, initialState(id));
  }
  const issueNumberCache = loadIssueNumberCache(
    options.cachePath.replace(/\.issue-closure-cache\.json$/, '.ts-clean-code-issue-cache.json'),
  );
  const budget = newBudget(options);
  let attempted = 0;
  let closedAsDraft = 0;
  let needsHuman = 0;
  let retried = 0;
  let skipped = 0;
  let processedCount = 0;
  while (processedCount < options.maxIssues) {
    const ready = nextUnblocked(order, graph, cache);
    const next = options.singleIssue ? ready.find((id) => id === options.singleIssue) : ready[0];
    if (!next) break;
    if (budgetExhausted(budget)) {
      console.log('[close-loop] budget exhausted; stopping');
      break;
    }
    const issue = targetIssues.find((i) => i.id === next);
    if (!issue) break;
    const state = cache[next] ?? initialState(next);
    const result = await runLifecycle({
      issue,
      state,
      githubIssueNumber: issueNumberCache[next],
      options,
      deps,
      budget,
      cachePath: options.cachePath,
      executionLogPath: options.executionLogPath,
      cache,
    });
    cache = result.nextCache;
    appendExecutionLog(options.executionLogPath, result.logLines);
    processedCount += 1;
    const final = result.finalState;
    if (final.phase === 'awaiting-review' || final.phase === 'pr-open') {
      closedAsDraft += 1;
    } else if (final.phase === 'needs-human-review') {
      needsHuman += 1;
    } else if (final.phase === 'pending' && final.attempts < options.maxRetries) {
      retried += 1;
    } else {
      skipped += 1;
    }
    attempted += 1;
  }
  return { attempted, closedAsDraft, needsHuman, retried, skipped, cache };
}

function relativeForLog(absPath: string, repoRoot: string): string {
  const rel = absPath.startsWith(`${repoRoot}/`) ? absPath.slice(repoRoot.length + 1) : absPath;
  return rel;
}

/** Append a batch of human-friendly log lines to `EXECUTION_LOG.md`. */
function appendExecutionLog(path: string, lines: readonly string[]): void {
  if (lines.length === 0) return;
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) writeFileSync(path, '# Execution Log\n\n');
  appendFileSync(path, `${lines.join('\n')}\n`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<number> {
  const flags = parseCli();
  const options: OrchestratorOptions = {
    repoRoot: process.cwd(),
    specDocs: flags.specDocs,
    cachePath: flags.cachePath,
    executionLogPath: flags.executionLogPath,
    repoSlug: flags.repo,
    maxIssues: flags.maxIssues,
    maxPerplexityCalls: flags.maxPerplexityCalls,
    maxLlmTokens: flags.maxLlmTokens,
    perIssueTimeoutMs: flags.perIssueTimeoutMs,
    budgetUsd: flags.budgetUsd,
    ...(flags.filter ? { filter: flags.filter } : {}),
    dryRun: flags.dryRun,
    ...(flags.singleIssue ? { singleIssue: flags.singleIssue } : {}),
    forceResearch: flags.forceResearch,
    maxRetries: flags.maxRetries,
    force: flags.force,
  };
  const deps = flags.dryRun ? dryRunDeps() : defaultDeps();
  console.log(
    `[close-loop] starting: repo=${options.repoSlug} dryRun=${String(options.dryRun)} maxIssues=${String(options.maxIssues)} budget=$${options.budgetUsd.toFixed(2)}`,
  );
  const outcome = await runLoop(options, deps);
  console.log(
    `[close-loop] done. attempted=${String(outcome.attempted)} closedAsDraft=${String(outcome.closedAsDraft)} needsHuman=${String(outcome.needsHuman)} retried=${String(outcome.retried)} skipped=${String(outcome.skipped)}`,
  );
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main().then((code) => process.exit(code));
}

// Re-export for tests / external callers.
export { BASELINE_GATES, failingGates, formatGateMatrix };
