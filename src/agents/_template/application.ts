/**
 * Application layer for the `_template` agent.
 *
 * Implements the protocol-neutral `TemplateAgentService` the JSON-RPC
 * dispatcher invokes, plus a deterministic 2-node LangGraph
 * (`plan` → `respond`) you can replace with the real workflow. No I/O,
 * no globals, no side effects at import time — external surfaces
 * belong under `tools/<surface>.ts`.
 *
 * The `scripts/newAgent.ts` generator rewrites every `_template` /
 * `TemplateAgent` token in this file to the new agent's name when
 * copying the skeleton (e.g. `_template` → `hello_agent`,
 * `TemplateAgent` → `HelloAgent`). Replace the request schemas, run
 * record, and graph nodes with the real shapes the agent needs.
 *
 * This module mirrors the lean `echo_agent` reference: a request
 * schema, a status schema, a run record, an in-memory repository, a
 * compiled LangGraph, and the service that ties them together.
 * @public
 */
import { randomUUID } from 'node:crypto';

import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';

import { AGENT_NAME, AGENT_VERSION } from './constants.js';

/**
 * Schema for the agent's primary `_template/start` JSON-RPC params.
 * Replace the fields with the real input shape.
 * @public
 */
export const TemplateAgentStartRequestSchema = z.object({
  tenantId: z.string().min(1).default('tenant-a'),
  input: z.string().min(1),
});

/**
 * Validated `_template/start` request.
 * @public
 */
export type TemplateAgentStartRequest = z.infer<typeof TemplateAgentStartRequestSchema>;

/**
 * Schema for `_template/status` JSON-RPC params.
 * @public
 */
export const TemplateAgentStatusRequestSchema = z.object({
  runId: z.string().min(1),
});

/**
 * Validated `_template/status` request.
 * @public
 */
export type TemplateAgentStatusRequest = z.infer<typeof TemplateAgentStatusRequestSchema>;

/**
 * The result returned by a single LangGraph run.
 *
 * Replace the `output` field (and any added fields) with the real
 * shape the agent produces.
 * @public
 */
export interface TemplateAgentRun {
  readonly runId: string;
  readonly tenantId: string;
  readonly input: string;
  readonly output: string;
  readonly state: 'completed';
  readonly nodeTrace: readonly string[];
  readonly agentName: typeof AGENT_NAME;
  readonly agentVersion: typeof AGENT_VERSION;
  readonly completedAt: string;
}

const TemplateAgentGraphState = Annotation.Root({
  input: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  plan: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  output: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  trace: Annotation<readonly string[]>({
    reducer: (current, next) => [...current, ...next],
    default: () => [],
  }),
});

/**
 * Logical state shape consumed by callers (without LangGraph's
 * internal channel decorators).
 * @public
 */
export interface TemplateAgentGraphStateValues {
  readonly input: string;
  readonly plan: string;
  readonly output: string;
  readonly trace: readonly string[];
}

/**
 * Compiled LangGraph as exposed to callers — only the `invoke` surface
 * is needed.
 * @public
 */
export interface TemplateAgentCompiledGraph {
  readonly invoke: (input: { input: string }) => Promise<TemplateAgentGraphStateValues>;
}

/**
 * Builds and compiles the deterministic `_template` LangGraph.
 *
 * Replace the `planNode` / `respondNode` bodies with the real
 * orchestration logic the agent needs.
 * @returns Compiled LangGraph instance ready to `invoke`.
 * @public
 */
export function buildTemplateAgentGraph(): TemplateAgentCompiledGraph {
  const graph = new StateGraph(TemplateAgentGraphState)
    .addNode('planNode', (state) => ({
      plan: `Plan for input: ${state.input}`,
      trace: ['plan'],
    }))
    .addNode('respondNode', (state) => ({
      output: `Processed: ${state.input}`,
      trace: ['respond'],
    }))
    .addEdge(START, 'planNode')
    .addEdge('planNode', 'respondNode')
    .addEdge('respondNode', END);
  const compiled = graph.compile();

  return {
    invoke: async (input): Promise<TemplateAgentGraphStateValues> => {
      const result = (await compiled.invoke({
        input: input.input,
      })) as TemplateAgentGraphStateValues;
      return result;
    },
  };
}

/**
 * Run table abstraction; the default in-memory implementation lives
 * below.
 * @public
 */
export interface TemplateAgentRunRepository {
  save: (run: TemplateAgentRun) => Promise<void>;
  findById: (runId: string) => Promise<TemplateAgentRun | undefined>;
}

/**
 * In-memory run repository for tests, smoke runs, and the default
 * service.
 * @public
 */
export class InMemoryTemplateAgentRunRepository implements TemplateAgentRunRepository {
  readonly #runs = new Map<string, TemplateAgentRun>();

  /**
   * Persists a run.
   * @param run - Completed LangGraph run.
   * @returns Resolves when stored.
   */
  public save(run: TemplateAgentRun): Promise<void> {
    this.#runs.set(run.runId, run);
    return Promise.resolve();
  }

  /**
   * Looks up a run by id.
   * @param runId - Run identifier.
   * @returns The stored run, or `undefined` when missing.
   */
  public findById(runId: string): Promise<TemplateAgentRun | undefined> {
    return Promise.resolve(this.#runs.get(runId));
  }
}

/**
 * Construction options for {@link TemplateAgentService}.
 * @public
 */
export interface TemplateAgentServiceOptions {
  readonly graph?: TemplateAgentCompiledGraph;
  readonly repository?: TemplateAgentRunRepository;
  readonly clock?: () => Date;
  readonly idGenerator?: () => string;
}

/**
 * Protocol-neutral application service exercised by the JSON-RPC
 * dispatcher.
 *
 * The service wraps the compiled LangGraph so callers do not depend
 * on LangGraph types directly. Tests and certification scenarios go
 * through this surface.
 * @public
 */
export class TemplateAgentService {
  readonly #graph: TemplateAgentCompiledGraph;
  readonly #repository: TemplateAgentRunRepository;
  readonly #clock: () => Date;
  readonly #idGenerator: () => string;

  /**
   * Builds the service.
   * @param options - Optional graph / repository / clock overrides.
   */
  public constructor(options: TemplateAgentServiceOptions = {}) {
    this.#graph = options.graph ?? buildTemplateAgentGraph();
    this.#repository = options.repository ?? new InMemoryTemplateAgentRunRepository();
    this.#clock = options.clock ?? ((): Date => new Date());
    this.#idGenerator = options.idGenerator ?? ((): string => `_template-${randomUUID()}`);
  }

  /**
   * Dispatch for `_template/start`.
   * @param request - Validated start request envelope (may be unparsed
   *   — the service parses it defensively).
   * @returns Completed run.
   */
  public async start(request: unknown): Promise<TemplateAgentRun> {
    const parsed = TemplateAgentStartRequestSchema.parse(request);
    const runId = this.#idGenerator();
    const graphResult = await this.#graph.invoke({ input: parsed.input });
    const run: TemplateAgentRun = {
      runId,
      tenantId: parsed.tenantId,
      input: parsed.input,
      output: graphResult.output,
      state: 'completed',
      nodeTrace: graphResult.trace,
      agentName: AGENT_NAME,
      agentVersion: AGENT_VERSION,
      completedAt: this.#clock().toISOString(),
    };
    await this.#repository.save(run);
    return run;
  }

  /**
   * Dispatch for `_template/status`.
   * @param request - Validated status request envelope.
   * @returns The stored run.
   * @throws Error when the run does not exist in this process.
   */
  public async status(request: unknown): Promise<TemplateAgentRun> {
    const parsed = TemplateAgentStatusRequestSchema.parse(request);
    const run = await this.#repository.findById(parsed.runId);
    if (run === undefined) {
      throw new Error(`_template run not found: ${parsed.runId}`);
    }
    return run;
  }
}
