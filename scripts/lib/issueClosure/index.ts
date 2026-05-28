/**
 * Public barrel for the autonomous issue-closure loop.
 *
 * @file scripts/lib/issueClosure/index.ts
 * @public
 */

export type {
  BudgetController,
  ClosureCache,
  ContextPack,
  FileRef,
  FixOutcome,
  FixPlan,
  GateReport,
  GroundingResult,
  IssueState,
  IssueWorkItem,
  OrchestratorOptions,
  Phase,
  ReflectionVerdict,
} from './types.js';

export { DEFAULT_CACHE_PATH, initialState, loadCache, saveCache, transition, writeState } from './cache.js';

export { buildGraph, extractDeps, nextUnblocked, topoSort, type DepNode } from './depGraph.js';

export {
  analyze,
  extractAcceptanceCommands,
  extractExternalPackages,
  extractFileRefs,
  loadSnippets,
  splitSections,
} from './rca.js';

export {
  NULL_PERPLEXITY_CLIENT,
  buildQuery,
  decideTrigger,
  ground,
  type PerplexityClient,
} from './perplexityGrounding.js';

export {
  BASELINE_GATES,
  buildPrompt,
  composeCommands,
  deriveBranchAndPrTitle,
  plan,
  slugForBranch,
} from './planner.js';

export {
  CURSOR_CLI_RUNNER,
  DRY_RUN_RUNNER,
  commit,
  currentDefaultBranch,
  ensureBranch,
  listChangedFiles,
  tail,
  type FixerRunner,
} from './fixer.js';

export {
  DRY_RUN_COMMAND_RUNNER,
  SHELL_COMMAND_RUNNER,
  failingGates,
  formatGateMatrix,
  runGates,
  type CommandRunner,
} from './tester.js';

export { PASS_THROUGH_JUDGE, buildReflectionPrompt, reflect, type LlmJudge } from './reflector.js';

export {
  GH_CLI_BRIDGE,
  loadIssueNumberCache,
  renderPrBody,
  type EnsurePrInput,
  type EnsurePrOutput,
  type GithubBridge,
} from './githubBridge.js';
