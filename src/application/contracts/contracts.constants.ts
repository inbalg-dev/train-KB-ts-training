/**
 * Constants for the vertical-agent contract loader.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.2. Mirrors the
 * eight Python-parity contract documents.
 */

/**
 * Canonical 8-file pod-wide contract bundle (the legacy
 * `vertical-agent/*.md` layout). Filenames mirror the Python reference
 * at `va-op-alpha/vertical-agent/`.
 *
 * The TS pod's *per-agent* contract bundles live under
 * `src/agents/<name>/contracts/` and use the eight vertical filenames
 * exported as {@link AGENT_CONTRACT_REQUIRED_FILES}. The two
 * constants intentionally cover different physical locations and
 * concerns — pod-wide protocol contracts vs per-agent vertical
 * contracts. Do NOT merge them.
 * @public
 */
export const CONTRACT_REQUIRED_FILES = [
  'agent-card.md',
  'auth.md',
  'guardrails.md',
  'invocation.md',
  'memory.md',
  'rca-codefix.md',
  'tasks.md',
  'tools.md',
] as const;

/**
 * Stable string literal of every required pod-wide contract filename.
 * @public
 */
export type ContractRequiredFile = (typeof CONTRACT_REQUIRED_FILES)[number];

/**
 * Canonical 8-file per-agent vertical-contract bundle. Every agent
 * under `src/agents/<name>/contracts/` MUST ship these eight markdown
 * files (one per vertical: soul, skills, tools, router, memory,
 * manners, evaluation, orchestration).
 *
 * Source-of-truth: AGENTS.md and `.cursor/rules/30-naming-conventions.mdc`.
 * @public
 */
export const AGENT_CONTRACT_REQUIRED_FILES = [
  'EVALUATION.md',
  'MANNERS.md',
  'MEMORY.md',
  'ORCHESTRATION.md',
  'ROUTER.md',
  'SKILLS.md',
  'SOUL.md',
  'TOOLS.md',
] as const;

/**
 * Stable string literal of every required per-agent vertical-contract
 * filename.
 * @public
 */
export type AgentContractRequiredFile = (typeof AGENT_CONTRACT_REQUIRED_FILES)[number];
