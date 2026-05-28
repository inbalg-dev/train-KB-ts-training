/**
 * Agent Card Registry.
 *
 * In-process registry that holds:
 *
 * 1. Structured {@link OrchestrationAgentSummary} entries used as
 *    planner context (so the LLM knows what agents exist).
 * 2. Executable {@link OrchestrationAgentService} instances the graph's
 *    `agent_runner` node dispatches to.
 *
 * The registry itself never reads from `src/agents/<name>/contracts/`
 * — pod-wide platform modules MUST NOT import from `src/agents/...`,
 * because that would tightly couple the platform to one agent. The
 * composition root (`src/server.ts`) loads each agent's
 * vertical-contract bundle via
 * `@application/contracts.loadAgentContractBundles`, fingerprints it,
 * and threads the resulting `bundleSha256` + per-file SHA256s onto the
 * agent's {@link OrchestrationAgentSummary} *before* calling
 * `register()`. The registry then surfaces those fingerprints
 * unchanged through `getSummaries()` and `toPlannerContext()` so
 * planner-facing summaries and the wire-level AgentCard report the
 * same content-addressed bundle hash.
 * @public
 */

import type { OrchestrationAgentService, OrchestrationAgentSummary } from './types.js';

/**
 * A registered agent: the AgentCard summary + (optional) executable service.
 * @public
 */
export interface RegisteredOrchestrationAgent {
  readonly summary: OrchestrationAgentSummary;
  readonly service?: OrchestrationAgentService;
}

/**
 * Registry of agents the orchestrator can plan against and dispatch to.
 * @public
 */
export class OrchestrationAgentRegistry {
  readonly #agents = new Map<string, RegisteredOrchestrationAgent>();

  /**
   * Register (or replace) an agent.
   * @param entry - Summary + optional service.
   */
  public register(entry: RegisteredOrchestrationAgent): void {
    this.#agents.set(entry.summary.name, entry);
  }

  /**
   * Replace the executable service for an already-registered agent.
   * @param agentName - Agent identifier (matches `summary.name`).
   * @param service - Executable service.
   * @throws Error when the agent is not registered.
   */
  public registerService(agentName: string, service: OrchestrationAgentService): void {
    const existing = this.#agents.get(agentName);
    if (existing === undefined) {
      throw new Error(`Cannot attach service to unknown agent: ${agentName}`);
    }
    this.#agents.set(agentName, { summary: existing.summary, service });
  }

  /**
   * Return all registered agent summaries.
   * @returns Frozen array (snapshot) of summaries.
   */
  public getSummaries(): readonly OrchestrationAgentSummary[] {
    return Object.freeze([...this.#agents.values()].map((entry) => entry.summary));
  }

  /**
   * Look up the executable service for an agent.
   * @param agentName - Agent identifier.
   * @returns The service, or undefined when the agent has no in-process service.
   */
  public getService(agentName: string): OrchestrationAgentService | undefined {
    return this.#agents.get(agentName)?.service;
  }

  /**
   * Convert summaries to the planner-context dictionary shape the
   * `plan` graph node feeds into the system prompt.
   *
   * The optional `contractsBundleSha256` field is included when the
   * registered summary carries it (typically agents whose markdown
   * contracts were loaded off disk by the composition root). It is
   * omitted entirely otherwise, so JSON serialisation stays tidy for
   * agents without on-disk contracts such as remote A2A peers.
   * @returns Plain-object summaries safe to JSON-serialise.
   */
  public toPlannerContext(): readonly {
    readonly name: string;
    readonly capabilities: readonly string[];
    readonly description: string;
    readonly a2aMethods: readonly string[];
    readonly inputTypes: readonly string[];
    readonly outputTypes: readonly string[];
    readonly contractsBundleSha256?: string;
  }[] {
    return [...this.#agents.values()].map((entry) => {
      const base = {
        name: entry.summary.name,
        capabilities: entry.summary.capabilities,
        description: entry.summary.description,
        a2aMethods: entry.summary.a2aMethods,
        inputTypes: entry.summary.inputTypes,
        outputTypes: entry.summary.outputTypes,
      } as const;
      return entry.summary.contractsBundleSha256 === undefined
        ? base
        : { ...base, contractsBundleSha256: entry.summary.contractsBundleSha256 };
    });
  }

  /**
   * Test/diagnostic helper: list registered agent names.
   * @returns Sorted snapshot of registered names.
   */
  public listAgentNames(): readonly string[] {
    return [...this.#agents.keys()].toSorted();
  }
}
