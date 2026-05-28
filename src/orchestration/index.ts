/**
 * Orchestration barrel.
 *
 * Public surface for two coexisting orchestrator paths:
 *
 * 1. **Multi-agent planner** (`graph.ts`, `entryPoint.ts`, `registry.ts`,
 *    `types.ts`). Routes user requests through the
 *    `plan -> execute_agents -> agent_runner -> evaluate -> format_output`
 *    cycle. Agent-agnostic: agents register via the agent registry and
 *    are dispatched through the `OrchestrationAgentService` protocol.
 *    This is the future direction — see
 *    `implementation_andrules.md` §11.5.
 * 2. **Single-agent ReAct workflow** (`legacyAgentWorkflow.ts`). The
 *    `prepare -> reason -> act -> observe -> finalize` loop the runtime's
 *    `RuntimeOrchestrator` calls into today. Kept functional so the
 *    runtime surface does not regress while agents migrate to path 1.
 *
 * LangChain interop adapters (chat-model bridge, message conversion,
 * structured-tool factory) live in `langchainAdapters.ts` and are
 * re-exported here so consumers can depend on
 * `@orchestration/index.js` without knowing the file split.
 * @public
 */

// Multi-agent planner (new path).
export { ORCHESTRATION_DEFAULT_MAX_ITERATIONS, OrchestrationSessionLocks, buildOrchestratorGraph } from './graph.js';
export type {
  OrchestratorCompiledGraph,
  OrchestratorGraphConfig,
  OrchestratorRunnableContext,
  OrchestratorStateValues,
  OrchestrationAgentCard,
} from './graph.js';
export { OrchestratorEntryPoint, getOrchestrator, getOrchestratorHasOptions, resetOrchestrator } from './entryPoint.js';
export type {
  OrchestratorEntryPointOptions,
  OrchestratorInvocationResult,
  OrchestratorInvokeRequest,
  OrchestratorResumeRequest,
} from './entryPoint.js';
export { OrchestrationAgentRegistry } from './registry.js';
export type { RegisteredOrchestrationAgent } from './registry.js';
export { StubLlmProvider } from './types.js';
export type {
  OrchestrationAgentContractFileReference,
  OrchestrationAgentResult,
  OrchestrationAgentService,
  OrchestrationAgentSummary,
  OrchestrationExecutionPlan,
  OrchestrationLlmInvokeOptions,
  OrchestrationLlmMessage,
  OrchestrationLlmProvider,
  OrchestrationPlanStep,
} from './types.js';

// Single-agent ReAct workflow (legacy path, still wired into RuntimeOrchestrator).
export { DeterministicLlmProvider, LangGraphAgentWorkflow, NoopToolExecutor } from './legacyAgentWorkflow.js';
export type {
  LangGraphAgentNode,
  LangGraphAgentRunRequest,
  LangGraphAgentRunResult,
  LangGraphAgentStep,
  LangGraphAgentWorkflowOptions,
  LangGraphCompletionReason,
  LangGraphRouteKind,
} from './legacyAgentWorkflow.js';

// LangChain interop adapters.
export {
  LangChainChatModelAdapter,
  createLangChainStructuredTools,
  fromLangChainMessage,
  toLangChainMessages,
} from './langchainAdapters.js';
export type {
  LangChainChatModelAdapterOptions,
  LangChainChatModelLike,
  LangChainStructuredToolsOptions,
  LangGraphToolDescriptor,
} from './langchainAdapters.js';
