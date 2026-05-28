/**
 * Shared orchestration types: agent service protocol, agent summaries,
 * planner messages, and execution-plan shapes.
 *
 * Kept intentionally framework-agnostic so the planner LLM, the agent
 * registry, and the graph can evolve independently.
 * @public
 */

/**
 * Minimum protocol the orchestrator needs to invoke an in-process agent.
 *
 * Agents may expose richer surfaces (e.g. `hello_agent.HelloAgentService`)
 * but the orchestrator only depends on `execute(input) -> string`.
 * @public
 */
export interface OrchestrationAgentService {
  /**
   * Execute the agent's main capability and return a textual result.
   * @param input - Free-form natural-language input to the agent.
   * @returns Stringified agent output.
   */
  execute: (input: string) => Promise<string>;
}

/**
 * Content-addressed reference to a single contract file inside a
 * per-agent vertical-contract bundle. Carries only the file path and
 * its SHA256, never the markdown body — matches the shape of the
 * runtime-side `RuntimeAgentContractsReference['files'][number]` so the
 * planner-facing and HTTP-facing surfaces describe contracts the same
 * way.
 * @public
 */
export interface OrchestrationAgentContractFileReference {
  readonly relativePath: string;
  readonly contentSha256: string;
}

/**
 * Structured AgentCard summary used as planner context.
 *
 * `contractsBundleSha256` / `contractsFiles` are optional because not
 * every {@link OrchestrationAgentSummary} originates from an in-pod
 * agent with on-disk markdown contracts (a future remote A2A peer
 * registered here would carry no local bundle). When present, the
 * fingerprints are produced by the same loader the runtime AgentCard
 * uses (`@application/contracts.loadAgentContractBundle`), so a single
 * agent reports the same `bundleSha256` on both surfaces.
 * @public
 */
export interface OrchestrationAgentSummary {
  readonly name: string;
  readonly version: string;
  readonly capabilities: readonly string[];
  readonly description: string;
  readonly inputTypes: readonly string[];
  readonly outputTypes: readonly string[];
  readonly a2aMethods: readonly string[];
  readonly relationships: readonly string[];
  readonly contractsBundleSha256?: string;
  readonly contractsFiles?: readonly OrchestrationAgentContractFileReference[];
}

/**
 * One step inside an execution plan.
 * @public
 */
export interface OrchestrationPlanStep {
  readonly agent: string;
  readonly input: string;
  readonly dependsOn?: readonly number[];
}

/**
 * The structured plan returned by the planner LLM.
 * @public
 */
export interface OrchestrationExecutionPlan {
  readonly steps: readonly OrchestrationPlanStep[];
}

/**
 * One agent-step result accumulated by the orchestrator.
 * @public
 */
export interface OrchestrationAgentResult {
  readonly agent: string;
  readonly output: string;
  readonly status: 'completed' | 'failed' | 'skipped';
  /**
   * Index of the originating plan step within `executionPlan.steps`,
   * populated by the DAG scheduler so downstream waves can resolve
   * `dependsOn` references and substitute upstream outputs into
   * downstream inputs (absent for synthetic results such as the
   * `'skipped'` placeholder emitted when the plan is empty).
   */
  readonly stepIndex?: number;
}

/**
 * Chat message shape used when calling the planner / evaluator LLM.
 * @public
 */
export interface OrchestrationLlmMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

/**
 * Optional invocation overrides accepted by {@link OrchestrationLlmProvider.invoke}.
 * @public
 */
export interface OrchestrationLlmInvokeOptions {
  readonly model?: string;
}

/**
 * LLM provider port used by the orchestrator's planner and evaluator
 * nodes. The default {@link StubLlmProvider} is deterministic and
 * dependency-free so the orchestrator works in unit tests out of the
 * box.
 * @public
 */
export interface OrchestrationLlmProvider {
  /**
   * Invoke the underlying LLM and return its raw text response.
   * @param messages - Ordered chat messages.
   * @param options - Optional invocation overrides.
   * @returns The model's textual reply.
   */
  invoke: (messages: readonly OrchestrationLlmMessage[], options?: OrchestrationLlmInvokeOptions) => Promise<string>;
}

/**
 * Default deterministic provider used when no real LLM is configured.
 * @public
 * @remarks
 * - For planner prompts: emits a single-step JSON plan that picks the
 *   first agent listed in the system context.
 * - For evaluator prompts: always returns `SUFFICIENT` so deterministic
 *   tests don't loop forever.
 */
export class StubLlmProvider implements OrchestrationLlmProvider {
  /**
   * Synchronously emit a deterministic response derived from the prompt.
   * @param messages - Ordered chat messages.
   * @returns Deterministic textual reply.
   */
  public invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const systemMessage = messages.find((message) => message.role === 'system');
    const userMessage = [...messages].toReversed().find((message) => message.role === 'user');
    const isEvaluator = systemMessage?.content.toLowerCase().includes('evaluate whether') === true;
    if (isEvaluator) {
      return Promise.resolve('SUFFICIENT');
    }

    const userInput = userMessage?.content ?? '';
    const firstAgent = parseFirstAgentFromContext(userInput);
    if (firstAgent === undefined) {
      return Promise.resolve(JSON.stringify({ steps: [] }));
    }
    return Promise.resolve(
      JSON.stringify({
        steps: [
          {
            agent: firstAgent,
            input: 'Process the user request',
          },
        ],
      }),
    );
  }
}

function parseFirstAgentFromContext(userMessage: string): string | undefined {
  const match = /^- (?<name>[^:]+):/mu.exec(userMessage);
  const name = match?.groups?.['name']?.trim();
  return name === undefined || name.length === 0 ? undefined : name;
}
