/**
 * Cost-aware Perplexity grounding for an issue.
 *
 * Decision tree per `/Users/itayn/.cursor/rules/perplexity-agent.mdc`:
 *
 *   - `Research:` front-matter present  → Tier-1 `ask` mode.
 *   - External package + version named  → Tier-1 `ask` (verify license + latest).
 *   - `--research` flag set on the run  → Tier-3 `ask-pro`.
 *   - Hygiene-only / no external dep    → SKIP.
 *   - Budget exhausted                  → SKIP + warn.
 *
 * The actual HTTP call is delegated to a `PerplexityClient` interface so the
 * orchestrator can inject a mock in tests, the live MCP in production, or the
 * `~/.cursor/skills/perplexity-search/scripts/search.py` Python script if the
 * MCP isn't available.
 *
 * @file scripts/lib/issueClosure/perplexityGrounding.ts
 * @public
 */

import type { BudgetController, ContextPack, GroundingResult } from './types.js';

/** A pluggable Perplexity client. */
export interface PerplexityClient {
  ask(
    query: string,
    opts: { mode: 'ask' | 'ask-pro'; contextSize: 'low' | 'medium' | 'high' },
  ): Promise<{
    summary: string;
    sources: readonly string[];
    estimatedCostUsd: number;
  }>;
}

/** A no-op client used when Perplexity isn't configured. */
export const NULL_PERPLEXITY_CLIENT: PerplexityClient = {
  ask(): Promise<never> {
    return Promise.reject(new Error('perplexity client not configured'));
  },
};

const SKIP_RESULT: GroundingResult = {
  performed: false,
  mode: 'skipped',
  summary: '',
  sources: [],
  costUsd: 0,
};

/** Decide whether to call Perplexity; if so, build the query and call. */
export async function ground(
  ctx: ContextPack,
  budget: BudgetController,
  client: PerplexityClient,
  opts: { readonly forceResearch: boolean },
): Promise<GroundingResult> {
  const trigger = decideTrigger(ctx, opts);
  if (trigger.kind === 'skip') {
    return { ...SKIP_RESULT, summary: trigger.reason };
  }
  if (budget.remainingPerplexityCalls <= 0) {
    return { ...SKIP_RESULT, summary: 'budget: max-perplexity-calls exhausted' };
  }
  if (budget.remainingUsd <= 0.005) {
    return { ...SKIP_RESULT, summary: 'budget: usd ceiling reached' };
  }
  try {
    const res = await client.ask(trigger.query, {
      mode: trigger.mode === 'tier-3-ask-pro' ? 'ask-pro' : 'ask',
      contextSize: 'low',
    });
    budget.remainingPerplexityCalls -= 1;
    budget.remainingUsd -= res.estimatedCostUsd;
    return {
      performed: true,
      mode: trigger.mode,
      summary: res.summary,
      sources: res.sources,
      costUsd: res.estimatedCostUsd,
    };
  } catch (err) {
    return {
      ...SKIP_RESULT,
      summary: `perplexity failed: ${(err as Error).message}`,
    };
  }
}

type TriggerDecision =
  | { readonly kind: 'skip'; readonly reason: string }
  | {
      readonly kind: 'fire';
      readonly mode: 'tier-1-ask' | 'tier-3-ask-pro';
      readonly query: string;
    };

/** Pure decision branch — exposed for unit testing. */
export function decideTrigger(ctx: ContextPack, opts: { readonly forceResearch: boolean }): TriggerDecision {
  const reasons: string[] = [];
  if (ctx.research) reasons.push(`front-matter Research="${ctx.research}"`);
  if (ctx.externalPackages.length > 0) {
    reasons.push(`external packages named: ${ctx.externalPackages.slice(0, 3).join(', ')}`);
  }
  if (opts.forceResearch) reasons.push('--research flag');
  if (reasons.length === 0) {
    return { kind: 'skip', reason: 'no Research key, no external packages, no --research flag' };
  }
  const mode: 'tier-1-ask' | 'tier-3-ask-pro' = opts.forceResearch ? 'tier-3-ask-pro' : 'tier-1-ask';
  const query = buildQuery(ctx);
  return { kind: 'fire', mode, query };
}

/** Compose a tight, single-purpose Perplexity query for one issue. */
export function buildQuery(ctx: ContextPack): string {
  const parts: string[] = [
    `For issue "${ctx.id} — ${ctx.title}" in an enterprise TypeScript agent kit (Node 22+, Fastify, hexagonal architecture), confirm: (a) the latest stable version of each named package and (b) any 2026 best-practice changes that affect the implementation.`,
  ];
  if (ctx.externalPackages.length > 0) {
    parts.push(`Packages: ${ctx.externalPackages.join(', ')}.`);
  }
  parts.push(
    'Return a 5-sentence summary plus the 3 most authoritative sources (official docs, GitHub releases, RFCs). Prefer 2026 sources.',
  );
  return parts.join(' ');
}
