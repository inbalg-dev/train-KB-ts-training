/**
 * Orchestrator entry point: single gateway for orchestrated requests.
 *
 * Composes the {@link OrchestrationAgentRegistry}, the LLM provider,
 * and the compiled {@link OrchestratorCompiledGraph} behind a small
 * `invoke` / `resume` API. The pod-wide JSON-RPC controller calls
 * through this surface for orchestrated A2A methods.
 *
 * Agents are registered explicitly at construction time (rather than
 * discovered off disk) to keep the orchestration module decoupled
 * from `src/agents/...` per the hexagonal-architecture rules in
 * `.dependency-cruiser.cjs`.
 * @public
 */

import { Command } from '@langchain/langgraph';

import {
  type OrchestratorCompiledGraph,
  type OrchestratorRunnableContext,
  type OrchestratorStateValues,
  ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
  OrchestrationSessionLocks,
  buildOrchestratorGraph,
} from './graph.js';
import { OrchestrationAgentRegistry, type RegisteredOrchestrationAgent } from './registry.js';
import { StubLlmProvider, type OrchestrationLlmProvider } from './types.js';

/**
 * Request payload accepted by {@link OrchestratorEntryPoint.invoke}.
 * @public
 */
export interface OrchestratorInvokeRequest {
  readonly sessionId: string;
  readonly userInput: string;
  readonly tenantId?: string;
}

/**
 * Request payload accepted by {@link OrchestratorEntryPoint.resume}.
 * @public
 */
export interface OrchestratorResumeRequest {
  readonly sessionId: string;
  readonly resumePayload: unknown;
  readonly tenantId?: string;
}

/**
 * Result returned from {@link OrchestratorEntryPoint.invoke} and {@link OrchestratorEntryPoint.resume}.
 * @public
 */
export interface OrchestratorInvocationResult {
  readonly sessionId: string;
  readonly tenantId: string;
  readonly output: string;
  readonly status: 'completed';
  readonly iteration: number;
  readonly resumed: boolean;
}

/**
 * Construction options for {@link OrchestratorEntryPoint}.
 * @public
 */
export interface OrchestratorEntryPointOptions {
  /**
   * Pre-built registry. When omitted, a fresh empty registry is created
   * and any `agents` entries are registered into it.
   */
  readonly registry?: OrchestrationAgentRegistry;
  /**
   * Agents to register at construction time. Convenient when the
   * caller doesn't need to keep a registry handle separately.
   */
  readonly agents?: readonly RegisteredOrchestrationAgent[];
  readonly llmProvider?: OrchestrationLlmProvider;
  readonly model?: string;
  readonly maxIterations?: number;
}

/**
 * Single gateway that drives the multi-agent orchestrator graph.
 *
 * Use this when the runtime needs to route a user request across
 * multiple registered agents (planner → fan-out → evaluate). For the
 * legacy single-agent ReAct loop reachable via
 * `RuntimeOrchestrator.run(...)`, see
 * `@/runtime/RuntimeOrchestrator` and the
 * `LangGraphAgentWorkflow` it wraps. The two paths coexist by design;
 * see `src/orchestration/index.ts` header comment for the rationale.
 * @public
 */
export class OrchestratorEntryPoint {
  readonly #registry: OrchestrationAgentRegistry;
  readonly #llmProvider: OrchestrationLlmProvider;
  readonly #model: string | undefined;
  readonly #maxIterations: number;
  readonly #sessionLocks = new OrchestrationSessionLocks();
  readonly #graph: OrchestratorCompiledGraph;

  /**
   * Build the entry point and compile the underlying graph.
   * @param options - Construction options.
   */
  public constructor(options: OrchestratorEntryPointOptions = {}) {
    this.#registry = options.registry ?? new OrchestrationAgentRegistry();
    for (const entry of options.agents ?? []) {
      this.#registry.register(entry);
    }
    this.#llmProvider = options.llmProvider ?? new StubLlmProvider();
    this.#model = options.model;
    this.#maxIterations = options.maxIterations ?? ORCHESTRATION_DEFAULT_MAX_ITERATIONS;
    this.#graph = buildOrchestratorGraph({ maxIterations: this.#maxIterations });
  }

  /**
   * Expose the registry for callers that want to register additional
   * agents after construction.
   * @returns The registry instance backing this entry point.
   */
  public get registry(): OrchestrationAgentRegistry {
    return this.#registry;
  }

  /**
   * Route a user request through the orchestrator graph.
   *
   * Acquires a per-session lock so multiple concurrent calls for the
   * same session run serially while still allowing parallel execution
   * across sessions.
   * @param request - Invocation request bundle (`sessionId`, `userInput`,
   *   optional `tenantId`).
   * @returns The orchestrator's textual output and metadata.
   */
  public async invoke(request: OrchestratorInvokeRequest): Promise<OrchestratorInvocationResult> {
    const tenantId = request.tenantId ?? 'tenant-a';
    return this.#sessionLocks.withLock(request.sessionId, async () => {
      const initialState: Partial<OrchestratorStateValues> = {
        sessionId: request.sessionId,
        input: request.userInput,
        agentCards: this.#registry.toPlannerContext(),
        results: [],
        history: [],
        iteration: 0,
        maxIterations: this.#maxIterations,
      };
      const finalState = await this.#graph.invoke(initialState, {
        configurable: this.#configurableFor(request.sessionId, tenantId),
      });
      return {
        sessionId: request.sessionId,
        tenantId,
        output: finalState.finalOutput,
        status: 'completed',
        iteration: finalState.iteration,
        resumed: false,
      };
    });
  }

  /**
   * Resume a previously paused graph (HITL or async agent callback).
   * @param request - Resume request bundle (`sessionId`, `resumePayload`,
   *   optional `tenantId`). The `resumePayload` is the value fed into
   *   the paused `interrupt()` call.
   * @returns The orchestrator's textual output and metadata.
   */
  public async resume(request: OrchestratorResumeRequest): Promise<OrchestratorInvocationResult> {
    const tenantId = request.tenantId ?? 'tenant-a';
    return this.#sessionLocks.withLock(request.sessionId, async () => {
      const finalState = await this.#graph.invoke(new Command({ resume: request.resumePayload }), {
        configurable: this.#configurableFor(request.sessionId, tenantId),
      });
      return {
        sessionId: request.sessionId,
        tenantId,
        output: finalState.finalOutput,
        status: 'completed',
        iteration: finalState.iteration,
        resumed: true,
      };
    });
  }

  #configurableFor(sessionId: string, tenantId: string): OrchestratorRunnableContext {
    const base: OrchestratorRunnableContext = {
      llmProvider: this.#llmProvider,
      agentRegistry: this.#registry,
      tenantId,
      thread_id: sessionId,
    };
    return this.#model === undefined ? base : { ...base, model: this.#model };
  }
}

let SINGLETON: OrchestratorEntryPoint | undefined;
let SINGLETON_HAS_OPTIONS = false;

/**
 * Return (or lazily create) the process-wide orchestrator entry point.
 *
 * Construction options are only honoured on the first call. Passing
 * options on a later call (after the singleton already exists) throws
 * — silently ignoring them used to hide bugs where a caller registered
 * agents with `getOrchestrator({ agents })` after another module had
 * already initialised the singleton with no agents. Use
 * {@link resetOrchestrator} from a test setup hook to rebuild the
 * singleton with fresh options.
 * @param options - First-call-only construction options.
 * @returns The shared entry point.
 * @throws Error when options are supplied after the singleton already exists.
 * @public
 */
export function getOrchestrator(options: OrchestratorEntryPointOptions = {}): OrchestratorEntryPoint {
  const hasOptions = Object.keys(options).length > 0;

  if (SINGLETON !== undefined) {
    if (hasOptions) {
      throw new Error(
        'getOrchestrator() was called with construction options after the singleton ' +
          'was already initialised. Call resetOrchestrator() first if you really meant ' +
          'to rebuild it, or pass no options to get the existing instance.',
      );
    }
    return SINGLETON;
  }

  SINGLETON = new OrchestratorEntryPoint(options);
  SINGLETON_HAS_OPTIONS = hasOptions;
  return SINGLETON;
}

/**
 * Reset the singleton entry point (for tests / explicit rebuild).
 * @public
 */
export function resetOrchestrator(): void {
  SINGLETON = undefined;
  SINGLETON_HAS_OPTIONS = false;
}

/**
 * Diagnostic helper: was the singleton built from caller-supplied options?
 *
 * Useful in tests that want to assert the production wiring path
 * actually configured the orchestrator (vs. Having been initialised by
 * a probe with no options).
 * @returns True when the singleton exists AND was built with options.
 * @public
 */
export function getOrchestratorHasOptions(): boolean {
  return SINGLETON !== undefined && SINGLETON_HAS_OPTIONS;
}
