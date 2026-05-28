/**
 * Reflection / critic pass before opening a PR.
 *
 * The reflector composes a structured prompt covering the issue's acceptance
 * bar, the diff outcome, and the gate matrix; the LLM critic returns a JSON
 * verdict that the orchestrator uses to decide PR-open vs retry vs handoff.
 *
 * Calls are delegated to a `LlmJudge` interface — production wires Anthropic /
 * OpenAI / Bedrock; tests inject a canned response.
 *
 * @file scripts/lib/issueClosure/reflector.ts
 * @public
 */

import type { BudgetController, ContextPack, FixOutcome, GateReport, ReflectionVerdict } from './types.js';
import { failingGates, formatGateMatrix } from './tester.js';

/** Pluggable LLM critic. */
export interface LlmJudge {
  judge(
    prompt: string,
    opts: { signal: AbortSignal },
  ): Promise<{
    verdict: ReflectionVerdict;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  }>;
}

/** A null judge that auto-approves only when every gate passed. */
export const PASS_THROUGH_JUDGE: LlmJudge = {
  judge(prompt) {
    const failed = /\bFAIL\b/.test(prompt);
    return Promise.resolve({
      verdict: {
        approve: !failed,
        severity: failed ? 'block' : 'ok',
        reasons: failed
          ? ['gate matrix shows FAIL — auto-block (no LLM judge configured)']
          : ['all gates passed (no LLM judge configured)'],
      },
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
    });
  },
};

/** Build the structured critic prompt — exposed for unit tests. */
export function buildReflectionPrompt(ctx: ContextPack, outcome: FixOutcome, gates: readonly GateReport[]): string {
  const failed = failingGates(gates);
  const lines: string[] = [];
  lines.push(`# Reflection — ${ctx.id}: ${ctx.title}`);
  lines.push('');
  lines.push(
    'You are an adversarial code-review critic. Evaluate whether the diff genuinely satisfies every "Strict mechanical acceptance" bullet AND respects the "Out of scope" guard rails. Be brief and concrete. Reply ONLY with a JSON object: { "approve": bool, "severity": "ok"|"warn"|"block", "reasons": string[], "suggestion"?: string }.',
  );
  lines.push('');
  lines.push('## Spec — Strict mechanical acceptance');
  for (const cmd of ctx.acceptanceCmds) lines.push(`- \`${cmd}\``);
  lines.push('');
  lines.push('## Spec — Out of scope');
  for (const item of ctx.outOfScope) lines.push(`- ${item}`);
  lines.push('');
  lines.push(`## Diff outcome`);
  lines.push(`- branch: \`${outcome.branch}\``);
  lines.push(`- modified files (${String(outcome.modified.length)}): ${outcome.modified.slice(0, 20).join(', ')}`);
  lines.push(`- created files (${String(outcome.created.length)}): ${outcome.created.slice(0, 20).join(', ')}`);
  lines.push(`- exit code: ${String(outcome.exitCode)}`);
  lines.push('');
  lines.push('## Gate matrix');
  lines.push(formatGateMatrix(gates));
  if (failed.length > 0) {
    lines.push('');
    lines.push('### Failing-gate excerpts');
    for (const g of failed) {
      lines.push(`#### \`${g.command}\` (exit ${String(g.exitCode)})`);
      lines.push('```');
      lines.push(g.stderrTail.length > 0 ? g.stderrTail : g.stdoutTail);
      lines.push('```');
    }
  }
  return lines.join('\n');
}

/** Call the LLM critic and return a verdict, charging the budget controller. */
export async function reflect(
  ctx: ContextPack,
  outcome: FixOutcome,
  gates: readonly GateReport[],
  judge: LlmJudge,
  budget: BudgetController,
  signal: AbortSignal,
): Promise<ReflectionVerdict> {
  const failed = failingGates(gates);
  if (failed.length > 0) {
    return {
      approve: false,
      severity: 'block',
      reasons: failed.map((g) => `gate failed: \`${g.command}\` exit=${String(g.exitCode)}`),
    };
  }
  const prompt = buildReflectionPrompt(ctx, outcome, gates);
  const res = await judge.judge(prompt, { signal });
  budget.remainingLlmTokens -= res.inputTokens + res.outputTokens;
  budget.remainingUsd -= res.estimatedCostUsd;
  return res.verdict;
}
