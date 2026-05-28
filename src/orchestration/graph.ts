/**
 * Core orchestrator LangGraph state graph.
 *
 * Implements the `plan -> execute_agents -> agent_runner -> evaluate -> format_output`
 * cycle modelled on `va_op_alpha.orchestration.graph` (Python reference).
 * The graph supports:
 *
 * - Parallel agent fan-out via `Send` from `execute_agents`.
 * - DAG scheduling honouring `OrchestrationPlanStep.dependsOn`:
 *   `execute_agents` runs one *wave* of ready steps at a time (all
 *   steps whose dependencies have completed) and re-enters itself
 *   until every step has a result. Independent steps in the same
 *   wave still fan out in parallel via `Send`.
 * - Upstream-output threading: `{{step:N}}` placeholders inside a
 *   step's `input` are substituted with the textual output of the
 *   step at index `N` once that step completes, letting plans pass
 *   data along DAG edges (`A` -\> `B` reading `A`'s result).
 * - HITL pauses via `interrupt()` inside `agent_runner` (used when no
 *   in-process service is registered for the requested agent).
 * - Bounded re-planning (`evaluate` may route back to `plan` up to
 *   `maxIterations` times).
 * - Per-thread checkpointing via `MemorySaver` (or any other
 *   `BaseCheckpointSaver`).
 *
 * The graph is agent-agnostic: agents are looked up via the
 * `OrchestrationAgentRegistry` injected through the LangGraph
 * `configurable` channel. This keeps `src/orchestration/` decoupled from
 * `src/agents/` (a hexagonal-architecture boundary enforced by
 * `.dependency-cruiser.cjs`).
 * @public
 */

import {
  Annotation,
  type BaseCheckpointSaver,
  Command,
  END,
  MemorySaver,
  type LangGraphRunnableConfig,
  Send,
  START,
  StateGraph,
  interrupt,
} from '@langchain/langgraph';
import pino from 'pino';
import type { Logger } from 'pino';

import type { OrchestrationAgentRegistry } from './registry.js';
import {
  StubLlmProvider,
  type OrchestrationAgentResult,
  type OrchestrationExecutionPlan,
  type OrchestrationLlmMessage,
  type OrchestrationLlmProvider,
  type OrchestrationPlanStep,
} from './types.js';

/**
 * Module-level pino logger.
 *
 * Reads its level from the `LOG_LEVEL` env (default `info`) and emits
 * structured JSON suitable for pod-wide log aggregators. Every
 * `graph:*` trace previously written via `console.log` now goes
 * through `traceLine`, which:
 *
 * 1. Emits a structured `{ scope, ...fields }` record at `info` level
 *    so pipelines can filter on individual fields.
 * 2. Mirrors a single human-readable line to stdout matching the
 *    previous format (`[graph:plan] enter session=...`) so the
 *    `npm run run:*-orchestrated` demos remain readable for humans.
 *    The mirror is suppressed when `LOG_LEVEL` is `silent` or below
 *    `info`.
 *
 * Pino is already a runtime dependency of the pod (`package.json`).
 */
/* eslint-disable n/no-process-env -- Module-level logger reads LOG_LEVEL at module init only. */
const logLevel = process.env['LOG_LEVEL'] ?? 'info';
/* eslint-enable n/no-process-env */
const orchestrationLogger: Logger = pino({
  name: 'orchestration.graph',
  level: logLevel,
});

function shouldMirrorToStdout(): boolean {
  return orchestrationLogger.isLevelEnabled('info');
}

/**
 * Structured trace helper used by every graph node.
 * @param scope - Sub-component emitting the trace (e.g. `plan`,
 *   `execute_agents`, `agent_runner`). Becomes part of the
 *   human-readable prefix `[graph:<scope>]` and the structured
 *   `scope` field.
 * @param fields - Arbitrary structured fields included in the JSON
 *   record. Order is preserved when rendered to the human-readable
 *   mirror.
 * @param message - Optional short message appended after the fields.
 */
function traceLine(scope: string, fields: Record<string, unknown>, message?: string): void {
  orchestrationLogger.info({ scope, ...fields }, message ?? scope);
  if (!shouldMirrorToStdout()) {
    return;
  }
  const rendered = renderHumanReadable(scope, fields, message);
  console.log(rendered);
}

function renderHumanReadable(scope: string, fields: Record<string, unknown>, message?: string): string {
  const parts: string[] = [`[graph:${scope}]`];
  if (message !== undefined && message.length > 0) {
    parts.push(message);
  }
  for (const [key, value] of Object.entries(fields)) {
    parts.push(`${key}=${renderFieldValue(value)}`);
  }
  return parts.join(' ');
}

function renderFieldValue(value: unknown): string {
  if (value === undefined) {
    return 'undefined';
  }
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'string') {
    return value.includes(' ') || value.includes('"') ? `"${value}"` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

/**
 * Default upper bound on plan/replan iterations.
 * @public
 */
export const ORCHESTRATION_DEFAULT_MAX_ITERATIONS = 3 as const;

/**
 * AgentCard payload as it appears in the orchestrator state (the
 * planner serialises this into a textual list).
 * @public
 */
export interface OrchestrationAgentCard {
  readonly name: string;
  readonly capabilities?: readonly string[];
  readonly description?: string;
  readonly a2aMethods?: readonly string[];
}

/**
 * Logical state shape consumed by callers and asserted by tests.
 * Matches the LangGraph annotation below 1-to-1.
 * @public
 */
export interface OrchestratorStateValues {
  readonly sessionId: string;
  readonly input: string;
  readonly agentCards: readonly OrchestrationAgentCard[];
  readonly executionPlan: OrchestrationExecutionPlan | undefined;
  readonly results: readonly OrchestrationAgentResult[];
  readonly history: readonly OrchestrationLlmMessage[];
  readonly finalOutput: string;
  readonly iteration: number;
  readonly maxIterations: number;
}

/**
 * Configurable channel passed through `RunnableConfig.configurable`.
 * @public
 */
export interface OrchestratorRunnableContext {
  readonly llmProvider?: OrchestrationLlmProvider;
  readonly model?: string;
  readonly agentRegistry?: OrchestrationAgentRegistry;
  /**
   * Tenant identifier the orchestrated run executes under. Threaded
   * into every agent invocation (in `agent_runner`) so per-tenant
   * scopes, quotas, and audits stay enforced. Defaults to `tenant-a`
   * when omitted (matches `OrchestratorEntryPoint.invoke`).
   */
  readonly tenantId?: string;
  /**
   * LangGraph passes through the thread id used for checkpointing; the
   * orchestrator uses it as the session id when invoked.
   */
  readonly thread_id?: string;
}

/**
 * Compile-time configuration accepted by {@link buildOrchestratorGraph}.
 * @public
 */
export interface OrchestratorGraphConfig {
  readonly maxIterations?: number;
  /**
   * Provide a custom checkpointer; defaults to {@link MemorySaver}.
   * Accepts any `BaseCheckpointSaver` (Postgres, Redis, custom, ...).
   * Set to `null` explicitly to disable checkpointing entirely (useful
   * when the same compiled graph is shared across many ad-hoc runs and
   * thread persistence isn't needed).
   */
  readonly checkpointer?: BaseCheckpointSaver | null;
}

const OrchestratorGraphState = Annotation.Root({
  sessionId: Annotation<string>({
    reducer: (_current, next) => next,
    default: () => '',
  }),
  input: Annotation<string>({
    reducer: (_current, next) => next,
    default: () => '',
  }),
  agentCards: Annotation<readonly OrchestrationAgentCard[]>({
    reducer: (_current, next) => next,
    default: () => [],
  }),
  executionPlan: Annotation<OrchestrationExecutionPlan | undefined>({
    reducer: (_current, next) => next,
    // eslint-disable-next-line unicorn/no-useless-undefined -- channel must initialise to a value; undefined signals "no plan yet"
    default: () => undefined,
  }),
  results: Annotation<readonly OrchestrationAgentResult[]>({
    reducer: (current, next) => {
      if (next.length === 0) {
        return next;
      }
      return [...current, ...next];
    },
    default: () => [],
  }),
  history: Annotation<readonly OrchestrationLlmMessage[]>({
    reducer: (current, next) => [...current, ...next],
    default: () => [],
  }),
  finalOutput: Annotation<string>({
    reducer: (_current, next) => next,
    default: () => '',
  }),
  iteration: Annotation<number>({
    reducer: (_current, next) => next,
    default: () => 0,
  }),
  maxIterations: Annotation<number>({
    reducer: (_current, next) => next,
    default: () => ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
  }),
});

interface AgentRunnerNodeState {
  readonly stepIndex: number;
  readonly agentName: string;
  readonly agentInput: string;
  readonly sessionId: string;
  readonly tenantId: string;
}

/**
 * Compiled graph surface returned by {@link buildOrchestratorGraph}.
 * Only `invoke` is needed by the entry point.
 * @public
 */
export interface OrchestratorCompiledGraph {
  readonly invoke: (
    state: Partial<OrchestratorStateValues> | Command,
    config?: { readonly configurable?: OrchestratorRunnableContext },
  ) => Promise<OrchestratorStateValues>;
}

/**
 * Build and compile the orchestrator graph.
 *
 * The compiled graph is `await graph.invoke(state, { configurable: ctx })`-ready.
 * Pass a `Command({ resume: payload })` instead of `state` to resume
 * after an `interrupt()`.
 * @param config - Compile-time options (max iterations, checkpointer).
 * @returns The compiled graph wrapper.
 * @public
 */
export function buildOrchestratorGraph(config: OrchestratorGraphConfig = {}): OrchestratorCompiledGraph {
  const checkpointer = config.checkpointer === null ? undefined : (config.checkpointer ?? new MemorySaver());

  const builder = new StateGraph(OrchestratorGraphState)
    .addNode('plan', planNode)
    .addNode('execute_agents', executeAgentsNode, { ends: ['agent_runner', 'evaluate'] })
    .addNode('agent_runner', agentRunnerNode)
    .addNode('evaluate', evaluateNode)
    .addNode('format_output', formatOutputNode)
    .addEdge(START, 'plan')
    .addEdge('plan', 'execute_agents')
    .addEdge('agent_runner', 'execute_agents')
    .addConditionalEdges('evaluate', evaluateRouter, ['format_output', 'plan'])
    .addEdge('format_output', END);

  const compiled = checkpointer === undefined ? builder.compile() : builder.compile({ checkpointer });

  return {
    invoke: async (state, options): Promise<OrchestratorStateValues> => {
      const result = (await compiled.invoke(state as never, options as never)) as OrchestratorStateValues;
      return result;
    },
  };
}

async function planNode(
  state: OrchestratorStateValues,
  config: LangGraphRunnableConfig,
): Promise<Partial<OrchestratorStateValues>> {
  const ctx = (config.configurable ?? {}) as OrchestratorRunnableContext;
  traceLine(
    'plan',
    {
      session: state.sessionId,
      iteration: state.iteration,
      input: state.input,
      agentCards: state.agentCards.map((c) => c.name).join(','),
    },
    'enter',
  );
  const llmProvider = ctx.llmProvider ?? new StubLlmProvider();
  const cardsContext = state.agentCards
    .map((card) => `- ${card.name}: ${(card.capabilities ?? []).join(', ')}`)
    .join('\n');

  const messages: OrchestrationLlmMessage[] = [
    {
      role: 'system',
      content:
        'You are an orchestrator planner. Given available agents and a user request, ' +
        "produce a JSON execution plan with 'steps' array. Each step has 'agent', " +
        "'input', and optionally 'dependsOn' (list of step indices for ordering).",
    },
    {
      role: 'user',
      content:
        `Available agents:\n${cardsContext}\n\nUser request: ${state.input}\n\n` +
        'Respond with a JSON execution plan.',
    },
  ];

  const response = await llmProvider.invoke(messages, ctx.model === undefined ? undefined : { model: ctx.model });
  const { plan, parseError } = parseExecutionPlan(response, state.agentCards);
  traceLine(
    'plan',
    {
      steps: plan.steps.length,
      plan: plan.steps,
      ...(parseError === undefined ? {} : { parseError }),
    },
    'exit',
  );

  const history: OrchestrationLlmMessage[] =
    parseError === undefined ? [] : [{ role: 'system', content: `[planner-warning] ${parseError}` }];

  return {
    executionPlan: plan,
    iteration: state.iteration + 1,
    ...(history.length > 0 ? { history } : {}),
  };
}

function executeAgentsNode(state: OrchestratorStateValues, config: LangGraphRunnableConfig): Promise<Command> {
  const steps = state.executionPlan?.steps ?? [];
  traceLine(
    'execute_agents',
    {
      session: state.sessionId,
      stepCount: steps.length,
      resultsSoFar: state.results.length,
    },
    'enter',
  );
  if (steps.length === 0) {
    traceLine('execute_agents', { goto: 'evaluate' }, 'no steps -> skipped');
    const skippedResult: OrchestrationAgentResult = {
      agent: 'none',
      output: 'No agents to execute',
      status: 'skipped',
    };
    return Promise.resolve(new Command({ update: { results: [skippedResult] }, goto: 'evaluate' }));
  }

  const ctx = (config.configurable ?? {}) as OrchestratorRunnableContext;
  const tenantId = ctx.tenantId ?? 'tenant-a';

  const resultByIndex = new Map<number, OrchestrationAgentResult>();
  for (const result of state.results) {
    if (typeof result.stepIndex === 'number') {
      resultByIndex.set(result.stepIndex, result);
    }
  }

  const remaining = steps.map((step, index) => ({ step, index })).filter(({ index }) => !resultByIndex.has(index));

  if (remaining.length === 0) {
    traceLine('execute_agents', { goto: 'evaluate' }, 'all steps complete');
    return Promise.resolve(new Command({ goto: 'evaluate' }));
  }

  const ready = remaining.filter(({ step }) => {
    const deps = step.dependsOn ?? [];
    return deps.every((dep) => {
      const upstream = resultByIndex.get(dep);
      return upstream?.status === 'completed';
    });
  });

  if (ready.length === 0) {
    const blocked = remaining.map(({ index, step }) => {
      const failedDeps = (step.dependsOn ?? []).filter((dep) => {
        const upstream = resultByIndex.get(dep);
        return upstream?.status !== 'completed';
      });
      return { index, agent: step.agent, blockedBy: failedDeps };
    });
    traceLine('execute_agents', { goto: 'evaluate', blocked }, 'no ready steps');
    const skippedResults: OrchestrationAgentResult[] = blocked.map(({ index, agent, blockedBy }) => ({
      agent,
      output: `step ${index} skipped: unmet dependencies [${blockedBy.join(',')}]`,
      status: 'skipped',
      stepIndex: index,
    }));
    return Promise.resolve(new Command({ update: { results: skippedResults }, goto: 'evaluate' }));
  }

  const sends = ready.map(({ step, index }) => {
    const resolvedInput = substituteStepReferences(step.input, resultByIndex);
    return new Send('agent_runner', {
      stepIndex: index,
      agentName: step.agent,
      agentInput: resolvedInput,
      sessionId: state.sessionId,
      tenantId,
    } satisfies AgentRunnerNodeState);
  });
  traceLine(
    'execute_agents',
    {
      tenant: tenantId,
      fanOut: sends.length,
      stepIndices: ready.map((r) => r.index).join(','),
      agents: ready.map((r) => r.step.agent).join(','),
    },
    'wave fan-out -> agent_runner',
  );
  return Promise.resolve(new Command({ goto: sends }));
}

/**
 * Replace `{{step:N}}` tokens in a step input with the textual output
 * of the completed step at index `N`. Unknown indices are left as-is
 * so failures surface in the agent's own logs rather than being
 * silently dropped.
 * @param input - Step input that may contain `{{step:N}}` tokens.
 * @param resultByIndex - Map of completed-step index to result envelope.
 * @returns The input with every resolvable token substituted.
 */
function substituteStepReferences(input: string, resultByIndex: ReadonlyMap<number, OrchestrationAgentResult>): string {
  return input.replaceAll(/\{\{\s*step:(?<index>\d+)\s*\}\}/gu, (match, ..._args: unknown[]) => {
    const groups = (_args.at(-1) ?? {}) as { readonly index?: string };
    const rawIndex = groups.index;
    if (rawIndex === undefined) {
      return match;
    }
    const index = Number.parseInt(rawIndex, 10);
    const upstream = resultByIndex.get(index);
    if (upstream?.status !== 'completed') {
      return match;
    }
    return upstream.output;
  });
}

async function agentRunnerNode(
  runnerState: AgentRunnerNodeState,
  config: LangGraphRunnableConfig,
): Promise<Partial<OrchestratorStateValues>> {
  const ctx = (config.configurable ?? {}) as OrchestratorRunnableContext;
  const registry = ctx.agentRegistry;
  const service = registry?.getService(runnerState.agentName);
  const transport =
    service === undefined
      ? 'hitl-interrupt'
      : (service as { readonly transportLabel?: unknown }).transportLabel === 'a2a'
        ? 'a2a'
        : 'in-process';
  traceLine(
    'agent_runner',
    {
      step: runnerState.stepIndex,
      agent: runnerState.agentName,
      tenant: runnerState.tenantId,
      transport,
      input: runnerState.agentInput,
    },
    'enter',
  );

  if (service !== undefined) {
    try {
      const output = await service.execute(runnerState.agentInput);
      traceLine(
        'agent_runner',
        {
          step: runnerState.stepIndex,
          agent: runnerState.agentName,
          status: 'completed',
          output,
        },
        'exit',
      );
      const result: OrchestrationAgentResult = {
        agent: runnerState.agentName,
        output,
        status: 'completed',
        stepIndex: runnerState.stepIndex,
      };
      return { results: [result] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      traceLine(
        'agent_runner',
        {
          step: runnerState.stepIndex,
          agent: runnerState.agentName,
          status: 'failed',
          error: message,
        },
        'exit',
      );
      const result: OrchestrationAgentResult = {
        agent: runnerState.agentName,
        output: `agent ${runnerState.agentName} failed: ${message}`,
        status: 'failed',
        stepIndex: runnerState.stepIndex,
      };
      return { results: [result] };
    }
  }

  traceLine(
    'agent_runner',
    {
      step: runnerState.stepIndex,
      agent: runnerState.agentName,
    },
    'no in-process service -> interrupt()',
  );
  try {
    const resumed: unknown = interrupt({
      agent: runnerState.agentName,
      input: runnerState.agentInput,
      reason: 'waiting_for_agent',
      tenantId: runnerState.tenantId,
    });
    const result: OrchestrationAgentResult = {
      agent: runnerState.agentName,
      output: typeof resumed === 'string' ? resumed : JSON.stringify(resumed),
      status: 'completed',
      stepIndex: runnerState.stepIndex,
    };
    return { results: [result] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const result: OrchestrationAgentResult = {
      agent: runnerState.agentName,
      output: `agent ${runnerState.agentName} interrupt failed: ${message}`,
      status: 'failed',
      stepIndex: runnerState.stepIndex,
    };
    return { results: [result] };
  }
}

async function evaluateNode(
  state: OrchestratorStateValues,
  config: LangGraphRunnableConfig,
): Promise<Partial<OrchestratorStateValues>> {
  const ctx = (config.configurable ?? {}) as OrchestratorRunnableContext;
  const llmProvider = ctx.llmProvider ?? new StubLlmProvider();
  const iteration = state.iteration;
  const maxIterations = state.maxIterations || ORCHESTRATION_DEFAULT_MAX_ITERATIONS;
  traceLine(
    'evaluate',
    {
      iteration: `${iteration}/${maxIterations}`,
      resultCount: state.results.length,
    },
    'enter',
  );

  if (iteration >= maxIterations) {
    traceLine('evaluate', { goto: 'finalize' }, 'max iterations reached');
    return { finalOutput: formatResults(state.results) };
  }

  const resultsText = state.results.map((result) => `- ${result.agent}: ${result.output}`).join('\n');

  const messages: OrchestrationLlmMessage[] = [
    {
      role: 'system',
      content:
        'Evaluate whether the agent results sufficiently answer the user request. ' +
        "Respond with exactly 'SUFFICIENT' or 'REPLAN'.",
    },
    {
      role: 'user',
      content: `User request: ${state.input}\n\nAgent results:\n${resultsText}`,
    },
  ];

  const response = await llmProvider.invoke(messages, ctx.model === undefined ? undefined : { model: ctx.model });

  traceLine('evaluate', { verdict: response.trim() }, 'llm verdict');
  if (response.toUpperCase().includes('REPLAN') && iteration < maxIterations) {
    traceLine('evaluate', { decision: 'REPLAN', goto: 'plan' }, 'exit');
    return { executionPlan: undefined, results: [] };
  }
  traceLine('evaluate', { decision: 'SUFFICIENT', goto: 'format_output' }, 'exit');
  return { finalOutput: formatResults(state.results) };
}

function evaluateRouter(state: OrchestratorStateValues): 'format_output' | 'plan' {
  const next = state.finalOutput.length > 0 ? 'format_output' : 'plan';
  traceLine('router', { from: 'evaluate', to: next });
  return next;
}

function formatOutputNode(state: OrchestratorStateValues): Promise<Partial<OrchestratorStateValues>> {
  const finalOutput = state.finalOutput.length > 0 ? state.finalOutput : formatResults(state.results);
  traceLine('format_output', { finalOutput });
  return Promise.resolve({ finalOutput });
}

function parseExecutionPlan(
  response: string,
  agentCards: readonly OrchestrationAgentCard[],
): { readonly plan: OrchestrationExecutionPlan; readonly parseError?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      plan: buildFallbackPlan(agentCards),
      parseError: `planner JSON parse failed: ${message}`,
    };
  }

  if (typeof parsed !== 'object' || parsed === null || !('steps' in parsed)) {
    return {
      plan: buildFallbackPlan(agentCards),
      parseError: 'planner response missing "steps" field; using single-agent fallback',
    };
  }

  const rawSteps = (parsed as { readonly steps: unknown }).steps;
  if (!Array.isArray(rawSteps)) {
    return {
      plan: buildFallbackPlan(agentCards),
      parseError: 'planner "steps" was not an array; using single-agent fallback',
    };
  }

  const steps = (rawSteps as readonly unknown[])
    .map((step) => coerceStep(step))
    .filter((step): step is OrchestrationPlanStep => step !== undefined);
  return { plan: { steps } };
}

function buildFallbackPlan(agentCards: readonly OrchestrationAgentCard[]): OrchestrationExecutionPlan {
  const first = agentCards[0];
  if (first === undefined) {
    return { steps: [] };
  }
  return {
    steps: [
      {
        agent: first.name,
        input: 'Process the user request',
      },
    ],
  };
}

function coerceStep(value: unknown): OrchestrationPlanStep | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const candidate = value as {
    agent?: unknown;
    input?: unknown;
    dependsOn?: unknown;
    depends_on?: unknown;
  };
  const agent = typeof candidate.agent === 'string' ? candidate.agent : undefined;
  const input = typeof candidate.input === 'string' ? candidate.input : '';
  if (agent === undefined || agent.length === 0) {
    return undefined;
  }
  const dependsRaw = candidate.dependsOn ?? candidate.depends_on;
  const dependsOn = Array.isArray(dependsRaw)
    ? dependsRaw.filter((entry): entry is number => Number.isInteger(entry))
    : undefined;
  return dependsOn === undefined ? { agent, input } : { agent, input, dependsOn };
}

function formatResults(results: readonly OrchestrationAgentResult[]): string {
  if (results.length === 0) {
    return 'No results produced.';
  }
  return results.map((result) => `[${result.agent}] ${result.output}`).join('\n');
}

/**
 * Per-session async lock registry. Mirrors the Python `SessionLock`.
 *
 * Each session id has its own FIFO queue: `withLock` runs the supplied
 * work serially within a session, and concurrently across sessions.
 * @public
 */
export class OrchestrationSessionLocks {
  readonly #tails = new Map<string, Promise<void>>();

  /**
   * Run `work` while holding the session's lock.
   * @param sessionId - Session identifier.
   * @param work - Async work to execute under the lock.
   * @returns The result of `work`.
   */
  public async withLock<TResult>(sessionId: string, work: () => Promise<TResult>): Promise<TResult> {
    const previousTail = this.#tails.get(sessionId) ?? Promise.resolve();
    let releaseSelf!: () => void;
    const selfTail = new Promise<void>((resolve) => {
      releaseSelf = resolve;
    });
    this.#tails.set(sessionId, selfTail);

    try {
      await previousTail;
      return await work();
    } finally {
      releaseSelf();
      if (this.#tails.get(sessionId) === selfTail) {
        this.#tails.delete(sessionId);
      }
    }
  }
}
