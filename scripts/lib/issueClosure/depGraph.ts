/**
 * Dependency graph + topological sort for spec-doc issues.
 *
 * Two signals are merged:
 *   1. body-grep — any `TS-(?:[A-Z0-9]+-)*\d{2}` token in the issue body that
 *      isn't this issue's own ID.
 *   2. out-of-scope removals — anything explicitly listed under §"Out of scope"
 *      is treated as a non-dependency.
 *
 * @file scripts/lib/issueClosure/depGraph.ts
 * @public
 */

import type { SpecIssue } from '../../dev/seedTsCleanCodeTickets.js';

/** A node in the dependency graph: id + the IDs it depends on. */
export interface DepNode {
  readonly id: string;
  readonly deps: readonly string[];
}

const ID_RE = /\bTS-(?:[A-Z0-9]+-)*\d{2}\b/g;

const DEP_HEADER_RE = /^### (?:Depends on|Blocked by|Prerequisites?)\s*$([\s\S]*?)(?=^### |(?![\s\S]))/gm;
const DEP_SENTENCE_RE = /\b(?:depends on|blocked by|requires|prerequisites?:?)\s+([^\n.]{0,200})/gi;

/**
 * Extract every other-issue ID referenced in this issue's body as an explicit
 * dependency. Two signals are honored:
 *
 *   1. A `### Depends on` / `### Blocked by` / `### Prerequisites` heading whose
 *      body lists the dependency IDs.
 *   2. Inline sentences containing "depends on TS-...", "blocked by TS-...",
 *      "requires TS-...", or "prerequisite[s]: TS-..." (within 200 chars).
 *
 * Anything appearing under `### Out of scope` is removed from the set.
 *
 * Casual cross-references in §"Why" / §"How" / §"Coding standards" are NOT
 * counted as dependencies — that produces too many false-positives for a real
 * sweep. Spec authors must declare deps explicitly.
 */
export function extractDeps(issue: SpecIssue): readonly string[] {
  const ids = new Set<string>();
  for (const block of issue.body.matchAll(DEP_HEADER_RE)) {
    const blockBody = block[1] ?? '';
    for (const m of blockBody.matchAll(ID_RE)) {
      if (m[0] !== issue.id) ids.add(m[0]);
    }
  }
  for (const sentence of issue.body.matchAll(DEP_SENTENCE_RE)) {
    const slice = sentence[0];
    for (const m of slice.matchAll(ID_RE)) {
      if (m[0] !== issue.id) ids.add(m[0]);
    }
  }
  const oosIdx = issue.body.indexOf('### Out of scope');
  if (oosIdx >= 0) {
    const oos = issue.body.slice(oosIdx);
    for (const m of oos.matchAll(ID_RE)) {
      if (ids.has(m[0])) ids.delete(m[0]);
    }
  }
  return [...ids].sort();
}

/** Build the full dependency graph for a list of issues. */
export function buildGraph(issues: readonly SpecIssue[]): readonly DepNode[] {
  const knownIds = new Set(issues.map((i) => i.id));
  return issues.map((issue) => ({
    id: issue.id,
    deps: extractDeps(issue).filter((d) => knownIds.has(d)),
  }));
}

/**
 * Topologically sort the graph. Throws on cycles (with a clear cycle path).
 *
 * Stable: among nodes ready at the same level, preserves the input order.
 */
export function topoSort(nodes: readonly DepNode[]): readonly string[] {
  const indeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    indeg.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const n of nodes) {
    for (const d of n.deps) {
      adj.get(d)?.push(n.id);
      indeg.set(n.id, (indeg.get(n.id) ?? 0) + 1);
    }
  }
  const ready: string[] = nodes.filter((n) => (indeg.get(n.id) ?? 0) === 0).map((n) => n.id);
  const order: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift();
    if (id === undefined) break;
    order.push(id);
    for (const next of adj.get(id) ?? []) {
      const remaining = (indeg.get(next) ?? 0) - 1;
      indeg.set(next, remaining);
      if (remaining === 0) ready.push(next);
    }
  }
  if (order.length !== nodes.length) {
    const stuck = nodes.filter((n) => !order.includes(n.id)).map((n) => n.id);
    throw new Error(`dependency cycle detected among issues: ${stuck.join(', ')}`);
  }
  return order;
}

/**
 * Given the topo order and a snapshot of the cache, return the IDs that are
 * unblocked: dependencies are all in a terminal state (`pr-open`, `awaiting-review`,
 * `needs-human-review`) AND the issue itself isn't in a terminal phase.
 */
export function nextUnblocked(
  order: readonly string[],
  graph: readonly DepNode[],
  cache: Readonly<Record<string, { readonly phase: string }>>,
): readonly string[] {
  const terminal = new Set(['pr-open', 'awaiting-review', 'needs-human-review']);
  const ready: string[] = [];
  const byId = new Map(graph.map((n) => [n.id, n]));
  for (const id of order) {
    const cur = cache[id];
    if (cur && terminal.has(cur.phase)) continue;
    const node = byId.get(id);
    if (!node) continue;
    const allDepsDone = node.deps.every((d) => {
      const dep = cache[d];
      return dep !== undefined && terminal.has(dep.phase);
    });
    if (allDepsDone || node.deps.length === 0) ready.push(id);
  }
  return ready;
}
