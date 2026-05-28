/**
 * Shared types for the autonomous issue-closure loop.
 *
 * @file scripts/lib/issueClosure/types.ts
 * @public
 */

import type { SpecIssue } from '../../dev/seedTsCleanCodeTickets.js';

/** Lifecycle phases per issue. See `docs/architecture/issue-closure-loop.md` §2. */
export type Phase =
  | 'pending'
  | 'rca-running'
  | 'grounding'
  | 'fixing'
  | 'testing'
  | 'reflecting'
  | 'pr-open'
  | 'awaiting-review'
  | 'needs-human-review';

/** A `path:line` citation parsed from the issue body. */
export interface FileRef {
  readonly path: string;
  readonly line: number;
}

/** Concrete RCA bundle handed to the planner / fixer / reflector. */
export interface ContextPack {
  readonly issue: SpecIssue;
  readonly id: string;
  readonly title: string;
  readonly why: string;
  readonly whatBlock: string;
  readonly whatRefs: readonly FileRef[];
  readonly whatRefSnippets: Readonly<Record<string, string>>;
  readonly howSteps: readonly string[];
  readonly acceptanceCmds: readonly string[];
  readonly dod: readonly string[];
  readonly outOfScope: readonly string[];
  readonly research: string | undefined;
  readonly externalPackages: readonly string[];
}

/** Output of an optional Perplexity grounding pass. */
export interface GroundingResult {
  readonly performed: boolean;
  readonly mode: 'skipped' | 'tier-1-ask' | 'tier-3-ask-pro' | 'cached';
  readonly summary: string;
  readonly sources: readonly string[];
  readonly costUsd: number;
}

/** A fully prepared sub-agent fix request. */
export interface FixPlan {
  readonly issueId: string;
  readonly branchName: string;
  readonly prTitle: string;
  readonly prompt: string;
  readonly commands: readonly string[];
}

/** What the fixer reports back from a sub-agent run. */
export interface FixOutcome {
  readonly branch: string;
  readonly commitSha: string | undefined;
  readonly modified: readonly string[];
  readonly created: readonly string[];
  readonly stdoutTail: string;
  readonly stderrTail: string;
  readonly exitCode: number;
}

/** One mechanical-acceptance / baseline gate result. */
export interface GateReport {
  readonly command: string;
  readonly exitCode: number;
  readonly durationMs: number;
  readonly stdoutTail: string;
  readonly stderrTail: string;
  readonly passed: boolean;
}

/** Critic verdict from the reflection step. */
export interface ReflectionVerdict {
  readonly approve: boolean;
  readonly severity: 'ok' | 'warn' | 'block';
  readonly reasons: readonly string[];
  readonly suggestion?: string;
}

/** Per-issue cache state row. */
export interface IssueState {
  readonly id: string;
  readonly phase: Phase;
  readonly attempts: number;
  readonly branch?: string;
  readonly prNumber?: number;
  readonly lastError?: string;
  readonly gates: readonly GateReport[];
  readonly grounding?: GroundingResult;
  readonly reflection?: ReflectionVerdict;
  readonly updatedAt: string;
}

/** Map id → state. */
export type ClosureCache = Readonly<Record<string, IssueState>>;

/** Budget tracker, mutated as the orchestrator runs. */
export interface BudgetController {
  remainingPerplexityCalls: number;
  remainingLlmTokens: number;
  remainingUsd: number;
  readonly chargedEvents: readonly {
    readonly kind: 'perplexity' | 'llm';
    readonly tokens?: number;
    readonly usd: number;
    readonly atIso: string;
  }[];
}

/** Top-level orchestrator config. */
export interface OrchestratorOptions {
  readonly repoRoot: string;
  readonly specDocs: readonly string[];
  readonly cachePath: string;
  readonly executionLogPath: string;
  readonly repoSlug: string;
  readonly maxIssues: number;
  readonly maxPerplexityCalls: number;
  readonly maxLlmTokens: number;
  readonly perIssueTimeoutMs: number;
  readonly budgetUsd: number;
  readonly filter?: RegExp;
  readonly dryRun: boolean;
  readonly singleIssue?: string;
  readonly forceResearch: boolean;
  readonly maxRetries: number;
  readonly force: boolean;
}

/** A snapshot of one issue + its cached state for a single iteration. */
export interface IssueWorkItem {
  readonly issue: SpecIssue;
  readonly state: IssueState;
  readonly githubIssueNumber: number | undefined;
}
