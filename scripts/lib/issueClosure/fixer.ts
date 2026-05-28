/**
 * Spawn a Cursor CLI sub-agent to apply a fix plan to the local checkout.
 *
 * Mirrors the existing `CursorCliCodeAgentAdapter` (`src/adapters/index.ts`)
 * pattern — a `FixerRunner` interface so tests can inject a deterministic
 * runner instead of spawning the real CLI.
 *
 * @file scripts/lib/issueClosure/fixer.ts
 * @public
 */

import { execFileSync, spawn } from 'node:child_process';

import type { FixOutcome, FixPlan } from './types.js';

/** Pluggable runner — production wires `cursor agent --print`. */
export interface FixerRunner {
  run(plan: FixPlan, ctx: { repoRoot: string; signal: AbortSignal }): Promise<FixOutcome>;
}

/** Production runner that shells out to `cursor agent --print "<prompt>"`. */
export const CURSOR_CLI_RUNNER: FixerRunner = {
  run(plan, ctx) {
    return new Promise<FixOutcome>((resolveResult, reject) => {
      const child = spawn('cursor', ['agent', '--print', plan.prompt], {
        cwd: ctx.repoRoot,
        stdio: ['ignore', 'pipe', 'pipe'],
        signal: ctx.signal,
      });
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
      child.on('error', reject);
      child.on('close', (exitCode) => {
        let modified: readonly string[] = [];
        let created: readonly string[] = [];
        try {
          modified = listChangedFiles(ctx.repoRoot, 'M');
          created = listChangedFiles(ctx.repoRoot, '??');
        } catch {
          // git query failed — leave lists empty.
        }
        resolveResult({
          branch: plan.branchName,
          commitSha: undefined,
          modified,
          created,
          stdoutTail: tail(Buffer.concat(stdout).toString('utf8')),
          stderrTail: tail(Buffer.concat(stderr).toString('utf8')),
          exitCode: exitCode ?? 1,
        });
      });
    });
  },
};

/** A safe deterministic runner used in dry-run / tests. */
export const DRY_RUN_RUNNER: FixerRunner = {
  run(plan) {
    return Promise.resolve({
      branch: plan.branchName,
      commitSha: undefined,
      modified: [],
      created: [],
      stdoutTail: `[dry-run] would invoke cursor agent for ${plan.issueId}`,
      stderrTail: '',
      exitCode: 0,
    });
  },
};

/** Ensure a fresh, up-to-date branch exists and is checked out. */
export function ensureBranch(repoRoot: string, branch: string): void {
  exec(repoRoot, ['git', 'fetch', 'origin']);
  const baseBranch = currentDefaultBranch(repoRoot);
  exec(repoRoot, ['git', 'checkout', baseBranch]);
  exec(repoRoot, ['git', 'pull', '--ff-only', 'origin', baseBranch]);
  const branches = exec(repoRoot, ['git', 'branch', '--list', branch]);
  if (branches.length > 0) {
    exec(repoRoot, ['git', 'checkout', branch]);
  } else {
    exec(repoRoot, ['git', 'checkout', '-b', branch]);
  }
}

/** Stage modified files and commit with the spec-doc-derived message. */
export function commit(repoRoot: string, outcome: FixOutcome, prTitle: string): string | undefined {
  const allTouched = [...outcome.modified, ...outcome.created];
  if (allTouched.length === 0) return undefined;
  exec(repoRoot, ['git', 'add', '--', ...allTouched]);
  const status = exec(repoRoot, ['git', 'status', '--porcelain']);
  if (status.length === 0) return undefined;
  exec(repoRoot, ['git', 'commit', '-m', prTitle]);
  return exec(repoRoot, ['git', 'rev-parse', 'HEAD']);
}

/** Detect the repo's default branch (`origin/HEAD` or fall back to `main`). */
export function currentDefaultBranch(repoRoot: string): string {
  try {
    const ref = exec(repoRoot, ['git', 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
    return ref.replace(/^origin\//, '') || 'main';
  } catch {
    return 'main';
  }
}

/** List files in a particular `git status --porcelain` letter class. */
export function listChangedFiles(repoRoot: string, statusLetter: string): readonly string[] {
  const out = exec(repoRoot, ['git', 'status', '--porcelain']);
  return out
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith(statusLetter))
    .map((line) => line.slice(statusLetter.length).trim());
}

/** Internal: run a git command and return trimmed stdout (or '' on failure). */
function exec(repoRoot: string, args: readonly string[]): string {
  const [program, ...rest] = args;
  if (program === undefined) return '';
  try {
    return execFileSync(program, rest, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return '';
  }
}

/** Keep the last ~4 KB of a large stdout/stderr blob. */
export function tail(text: string, limit = 4096): string {
  return text.length <= limit ? text : `…\n${text.slice(text.length - limit)}`;
}
