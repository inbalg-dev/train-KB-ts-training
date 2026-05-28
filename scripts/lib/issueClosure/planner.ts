/**
 * Translate a `ContextPack` + optional `GroundingResult` into a deterministic
 * `FixPlan`: branch name, PR title (verbatim from the spec doc's DoD),
 * Cursor-CLI sub-agent prompt, and the gate command list to run after the
 * sub-agent finishes.
 *
 * @file scripts/lib/issueClosure/planner.ts
 * @public
 */

import type { ContextPack, FixPlan, GroundingResult } from './types.js';

/** Slug a heading into a `kebab-case` token suitable for a branch name. */
export function slugForBranch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 -]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
}

/**
 * Pull the PR title out of the spec-doc DoD bullets. Falls back to a
 * Conventional-Commits-style default if the spec author left it out.
 */
export function deriveBranchAndPrTitle(ctx: ContextPack): {
  readonly branchName: string;
  readonly prTitle: string;
} {
  const titleSlug = slugForBranch(ctx.title);
  const branchName = `closure/${ctx.id.toLowerCase()}-${titleSlug}`;
  const dodTitle = ctx.dod.find((line) => /PR titled/i.test(line));
  let prTitle = `feat(${ctx.id.toLowerCase()}): ${ctx.title} (closes ${ctx.id})`;
  if (dodTitle) {
    const m = /`([^`]+)`/.exec(dodTitle);
    if (m && typeof m[1] === 'string' && m[1].length > 0) prTitle = m[1];
  }
  return { branchName, prTitle: prTitle.slice(0, 256) };
}

/** Baseline gates that run for every issue, regardless of acceptance commands. */
export const BASELINE_GATES = [
  'npm run typecheck',
  'npm run lint -- --max-warnings=0',
  'npm run boundaries',
  'npm run test:contract',
] as const;

/** Compose the full command list (acceptance + baseline, deduped, ordered). */
export function composeCommands(ctx: ContextPack): readonly string[] {
  const set = new Set<string>([...BASELINE_GATES]);
  for (const cmd of ctx.acceptanceCmds) set.add(cmd);
  return [...set];
}

/** Build the Markdown prompt the Cursor CLI sub-agent will receive on stdin. */
export function buildPrompt(
  ctx: ContextPack,
  grounding: GroundingResult,
  retryHistory: readonly {
    attempt: number;
    failedGates: string[];
    reflectionReasons: string[];
  }[],
): string {
  const lines: string[] = [];
  lines.push(`# Closure prompt — ${ctx.id}: ${ctx.title}`);
  lines.push('');
  lines.push(
    'You are a Cursor CLI sub-agent invoked by the autonomous issue-closure loop. Make the diff that fixes this issue. Never run `git push`. Never commit binaries. Stay strictly within the §"Out of scope" guard rails.',
  );
  lines.push('');
  lines.push('## Why this matters');
  lines.push(ctx.why);
  lines.push('');
  lines.push('## Current state (from the spec doc)');
  lines.push(ctx.whatBlock);
  lines.push('');
  if (Object.keys(ctx.whatRefSnippets).length > 0) {
    lines.push('### Code snippets at every cited file:line');
    for (const [key, snippet] of Object.entries(ctx.whatRefSnippets)) {
      lines.push(`#### \`${key}\``);
      lines.push('```');
      lines.push(snippet);
      lines.push('```');
      lines.push('');
    }
  }
  lines.push('## How to fix (numbered steps from the spec doc)');
  for (const step of ctx.howSteps) lines.push(step);
  lines.push('');
  if (grounding.performed) {
    lines.push('## External grounding (Perplexity, cost-aware)');
    lines.push(grounding.summary);
    if (grounding.sources.length > 0) {
      lines.push('');
      lines.push('Sources:');
      for (const url of grounding.sources) lines.push(`- ${url}`);
    }
    lines.push('');
  }
  lines.push('## Strict mechanical acceptance (every command MUST exit 0)');
  for (const cmd of ctx.acceptanceCmds) lines.push(`- \`${cmd}\``);
  lines.push('');
  lines.push('## Definition of done');
  for (const item of ctx.dod) lines.push(item);
  lines.push('');
  lines.push('## Out of scope (do NOT touch)');
  for (const item of ctx.outOfScope) lines.push(`- ${item}`);
  lines.push('');
  if (retryHistory.length > 0) {
    lines.push('## Previous attempts in this run');
    for (const r of retryHistory) {
      lines.push(`### Attempt ${r.attempt}`);
      if (r.failedGates.length > 0) {
        lines.push('Failed gates:');
        for (const g of r.failedGates) lines.push(`- ${g}`);
      }
      if (r.reflectionReasons.length > 0) {
        lines.push('Reflection reasons:');
        for (const reason of r.reflectionReasons) lines.push(`- ${reason}`);
      }
      lines.push('');
    }
  }
  lines.push('## Final instructions');
  lines.push('- Follow `implementation_andrules.md` and the modular folder contract for any new files.');
  lines.push('- Add or update tests so the acceptance commands above pass.');
  lines.push('- Do NOT push, do NOT open the PR — the orchestrator will.');
  lines.push('- Reply with a short summary of what you did + the list of files modified.');
  return lines.join('\n');
}

/** End-to-end: produce a deterministic plan from RCA + grounding. */
export function plan(
  ctx: ContextPack,
  grounding: GroundingResult,
  retryHistory: readonly {
    attempt: number;
    failedGates: string[];
    reflectionReasons: string[];
  }[] = [],
): FixPlan {
  const { branchName, prTitle } = deriveBranchAndPrTitle(ctx);
  return {
    issueId: ctx.id,
    branchName,
    prTitle,
    prompt: buildPrompt(ctx, grounding, retryHistory),
    commands: composeCommands(ctx),
  };
}
