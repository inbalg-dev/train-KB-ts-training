/**
 * Parsers that turn the per-agent `contracts/*.md` markdown into
 * structured planner context.
 *
 * Source-of-truth: the Python pod's
 * `va_op_alpha.orchestration.registry.AgentCardRegistry` reads
 * `SKILLS.md`, `SOUL.md`, and `ORCHESTRATION.md` at startup and feeds
 * the extracted strings into the planner LLM's system prompt
 * (`_parse_skills`, `_parse_soul`, `_parse_orchestration_relationships`).
 * This module ports those three parsers one-for-one so editing a TS
 * agent's markdown changes the planner's choice the same way it does
 * in Python.
 *
 * The parsers are intentionally **forgiving** (the Python ones are
 * forgiving too): a missing or malformed file yields an empty result
 * rather than throwing, so a partially-populated agent still
 * registers and the runtime can attribute the gap at log time
 * instead of failing the whole pod boot.
 *
 * No I/O. Callers pass the markdown body of one file at a time, or
 * pass a fully-loaded {@link ContractBundle} into
 * {@link extractAgentSummaryFromBundle}.
 * @public
 */
import type { ContractBundle } from './contracts.types.js';

const SKILLS_FILE = 'SKILLS.md';
const SOUL_FILE = 'SOUL.md';
const ORCHESTRATION_FILE = 'ORCHESTRATION.md';

/** Maximum number of skills returned to the planner per agent. */
const SKILLS_LIMIT = 20;

/**
 * Extracts up to {@link SKILLS_LIMIT} capability bullets from a
 * `SKILLS.md` body.
 *
 * Mirrors `_parse_skills` in
 * `va_op_alpha/orchestration/registry.py`: collects each bullet line
 * (`- ...` / `* ...`), skips heading lines (lines starting with `## `
 * that mention the word "skill"), and caps the result at 20 entries.
 * Empty bullets are dropped.
 * @param markdown - The full body of `SKILLS.md`. May be empty.
 * @returns Frozen list of capability strings (possibly empty).
 */
export function extractSkills(markdown: string): readonly string[] {
  const capabilities: string[] = [];
  for (const line of markdown.split(/\r?\n/u)) {
    const stripped = line.trim();
    if (stripped.startsWith('## ') && stripped.toLowerCase().includes('skill')) {
      continue;
    }
    if (stripped.startsWith('- ') || stripped.startsWith('* ')) {
      const capability = stripped.replace(/^[-*]\s+/u, '').trim();
      if (capability.length > 0) {
        capabilities.push(capability);
      }
    }
  }
  return Object.freeze(capabilities.slice(0, SKILLS_LIMIT));
}

/**
 * Extracts the agent description from a `SOUL.md` body.
 *
 * Mirrors `_parse_soul`: skips an optional YAML frontmatter block
 * (`---`-delimited), skips heading lines (`#`-prefixed), and returns
 * the first non-empty prose line. Returns `''` when no such line is
 * found.
 * @param markdown - The full body of `SOUL.md`. May be empty.
 * @returns The first prose line, or an empty string when absent.
 */
export function extractSoulDescription(markdown: string): string {
  const lines = markdown.split(/\r?\n/u);
  let inFrontmatter = false;
  let frontmatterClosed = false;
  let lineNumber = 0;
  for (const line of lines) {
    const stripped = line.trim();
    if (lineNumber === 0 && stripped === '---') {
      inFrontmatter = true;
      lineNumber += 1;
      continue;
    }
    if (inFrontmatter && !frontmatterClosed) {
      if (stripped === '---') {
        frontmatterClosed = true;
      }
      lineNumber += 1;
      continue;
    }
    if (stripped.length > 0 && !stripped.startsWith('#')) {
      return stripped;
    }
    lineNumber += 1;
  }
  return '';
}

/**
 * Extracts inter-agent relationship declarations from an
 * `ORCHESTRATION.md` body.
 *
 * Mirrors `_parse_orchestration_relationships`: scans for a heading
 * containing the word "relationship" (case-insensitive) and collects
 * subsequent bullets (`- ...` / `* ...`) until the next heading.
 * Returns an empty list when no such section exists. Empty bullets
 * are dropped.
 * @param markdown - The full body of `ORCHESTRATION.md`. May be empty.
 * @returns Frozen list of relationship declarations (possibly empty).
 */
export function extractOrchestrationRelationships(markdown: string): readonly string[] {
  const relationships: string[] = [];
  let inRelationships = false;
  for (const line of markdown.split(/\r?\n/u)) {
    const stripped = line.trim();
    if (stripped.startsWith('#') && stripped.toLowerCase().includes('relationship')) {
      inRelationships = true;
      continue;
    }
    if (!inRelationships) {
      continue;
    }
    if (stripped.startsWith('#')) {
      break;
    }
    if (stripped.startsWith('- ') || stripped.startsWith('* ')) {
      const relationship = stripped.replace(/^[-*]\s+/u, '').trim();
      if (relationship.length > 0) {
        relationships.push(relationship);
      }
    }
  }
  return Object.freeze(relationships);
}

/**
 * Aggregate planner-context view extracted from an agent's contract
 * bundle.
 * @public
 */
export interface ContractDerivedAgentSummary {
  readonly capabilities: readonly string[];
  readonly description: string;
  readonly relationships: readonly string[];
}

/**
 * Walks a {@link ContractBundle} and returns the planner-facing
 * fields that come from markdown content (capabilities,
 * description, relationships).
 *
 * Files that are missing from the bundle yield empty results for
 * their respective fields rather than throwing, so an agent with a
 * partial bundle still produces a usable summary.
 * @param bundle - Frozen contract bundle for a single agent.
 * @returns Frozen aggregate suitable for merging into an
 *   `OrchestrationAgentSummary`.
 */
export function extractAgentSummaryFromBundle(bundle: ContractBundle): ContractDerivedAgentSummary {
  const byPath = new Map(bundle.files.map((entry) => [entry.relativePath, entry]));
  const skillsBody = byPath.get(SKILLS_FILE)?.markdown ?? '';
  const soulBody = byPath.get(SOUL_FILE)?.markdown ?? '';
  const orchestrationBody = byPath.get(ORCHESTRATION_FILE)?.markdown ?? '';
  return Object.freeze({
    capabilities: extractSkills(skillsBody),
    description: extractSoulDescription(soulBody),
    relationships: extractOrchestrationRelationships(orchestrationBody),
  });
}
