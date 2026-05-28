/**
 * Application layer for `echo_agent`.
 *
 * Implements the deterministic 2-node LangGraph (`receive → transform`)
 * documented in `contracts/ORCHESTRATION.md`, plus the protocol-neutral
 * `EchoAgentService` the JSON-RPC dispatcher invokes. No I/O, no
 * globals, no side effects at import time.
 *
 * `echo_agent` is the canonical second agent in this pod. It is the
 * downstream consumer in the `hello_agent → echo_agent` multi-agent
 * demo (`scripts/runTwoAgentsViaOrchestrator.ts`).
 * @public
 */
import { randomUUID } from 'node:crypto';

import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';

import { AGENT_NAME, AGENT_VERSION } from './constants.js';

const EchoModeSchema = z.enum(['upper', 'reverse', 'shout']);

/**
 * Allowed transform modes for `echo/transform`.
 * @public
 */
export type EchoMode = z.infer<typeof EchoModeSchema>;

/**
 * Schema for `echo/transform` JSON-RPC params.
 * @public
 */
export const EchoTransformRequestSchema = z.object({
  tenantId: z.string().min(1).default('tenant-a'),
  text: z.string().min(1),
  mode: EchoModeSchema.default('upper'),
});

/**
 * Validated `echo/transform` request.
 * @public
 */
export type EchoTransformRequest = z.infer<typeof EchoTransformRequestSchema>;

/**
 * Schema for `echo/status` JSON-RPC params.
 * @public
 */
export const EchoStatusRequestSchema = z.object({
  runId: z.string().min(1),
});

/**
 * Validated `echo/status` request.
 * @public
 */
export type EchoStatusRequest = z.infer<typeof EchoStatusRequestSchema>;

/**
 * The result returned by a single LangGraph run.
 * @public
 */
export interface EchoAgentRun {
  readonly runId: string;
  readonly tenantId: string;
  readonly text: string;
  readonly mode: EchoMode;
  readonly output: string;
  readonly state: 'completed';
  readonly nodeTrace: readonly string[];
  readonly agentName: typeof AGENT_NAME;
  readonly agentVersion: typeof AGENT_VERSION;
  readonly completedAt: string;
}

const EchoGraphState = Annotation.Root({
  text: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  mode: Annotation<EchoMode>({
    reducer: (_, next) => next,
    default: () => 'upper',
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
 * Logical state shape consumed by callers.
 * @public
 */
export interface EchoGraphStateValues {
  readonly text: string;
  readonly mode: EchoMode;
  readonly output: string;
  readonly trace: readonly string[];
}

/**
 * Compiled LangGraph surface exposed to callers.
 * @public
 */
export interface EchoAgentCompiledGraph {
  readonly invoke: (input: { text: string; mode: EchoMode }) => Promise<EchoGraphStateValues>;
}

/**
 * Builds and compiles the deterministic `echo_agent` LangGraph.
 * @returns Compiled LangGraph instance ready to `invoke`.
 * @public
 */
export function buildEchoAgentGraph(): EchoAgentCompiledGraph {
  const graph = new StateGraph(EchoGraphState)
    .addNode('receiveNode', (state) => ({
      trace: ['receive'],
      text: state.text,
      mode: state.mode,
    }))
    .addNode('transformNode', (state) => ({
      output: applyTransform(state.text, state.mode),
      trace: ['transform'],
    }))
    .addEdge(START, 'receiveNode')
    .addEdge('receiveNode', 'transformNode')
    .addEdge('transformNode', END);
  const compiled = graph.compile();

  return {
    invoke: async (input): Promise<EchoGraphStateValues> => {
      const result = (await compiled.invoke({
        text: input.text,
        mode: input.mode,
      })) as EchoGraphStateValues;
      return result;
    },
  };
}

/**
 * Applies the requested transform.
 * @param text - Inbound text.
 * @param mode - Selected transform mode.
 * @returns Transformed text.
 */
export function applyTransform(text: string, mode: EchoMode): string {
  switch (mode) {
    case 'upper': {
      return text.toUpperCase();
    }
    case 'reverse': {
      // Demo agent: code-point reversal is intentional; emoji ZWJ
      // sequences are out of scope for the `'reverse'` mode contract.
      // eslint-disable-next-line @typescript-eslint/no-misused-spread
      return [...text].toReversed().join('');
    }
    case 'shout': {
      const trimmed = text.replace(/[\s!]+$/u, '');
      return `${trimmed.toUpperCase()}!`;
    }
  }
}

/**
 * Run table abstraction; the default in-memory implementation lives below.
 * @public
 */
export interface EchoAgentRunRepository {
  save: (run: EchoAgentRun) => Promise<void>;
  findById: (runId: string) => Promise<EchoAgentRun | undefined>;
}

/**
 * In-memory run repository for tests, smoke runs, and the default service.
 * @public
 */
export class InMemoryEchoAgentRunRepository implements EchoAgentRunRepository {
  readonly #runs = new Map<string, EchoAgentRun>();

  /**
   * Persists a run.
   * @param run - Completed LangGraph run.
   * @returns Resolves when stored.
   */
  public save(run: EchoAgentRun): Promise<void> {
    this.#runs.set(run.runId, run);
    return Promise.resolve();
  }

  /**
   * Looks up a run by id.
   * @param runId - Run identifier.
   * @returns The stored run, or `undefined` when missing.
   */
  public findById(runId: string): Promise<EchoAgentRun | undefined> {
    return Promise.resolve(this.#runs.get(runId));
  }
}

/**
 * Construction options for {@link EchoAgentService}.
 * @public
 */
export interface EchoAgentServiceOptions {
  readonly graph?: EchoAgentCompiledGraph;
  readonly repository?: EchoAgentRunRepository;
  readonly clock?: () => Date;
  readonly idGenerator?: () => string;
}

/**
 * Protocol-neutral application service for `echo_agent`.
 *
 * Mirrors the `HelloAgentService` shape: validate the request,
 * invoke the compiled LangGraph, persist the run, and return a
 * structured envelope. Consumed by both the in-process orchestration
 * bridge and the JSON-RPC dispatcher.
 * @public
 */
export class EchoAgentService {
  readonly #graph: EchoAgentCompiledGraph;
  readonly #repository: EchoAgentRunRepository;
  readonly #clock: () => Date;
  readonly #idGenerator: () => string;

  /**
   * Builds the service.
   * @param options - Optional graph / repository / clock overrides.
   */
  public constructor(options: EchoAgentServiceOptions = {}) {
    this.#graph = options.graph ?? buildEchoAgentGraph();
    this.#repository = options.repository ?? new InMemoryEchoAgentRunRepository();
    this.#clock = options.clock ?? ((): Date => new Date());
    this.#idGenerator = options.idGenerator ?? ((): string => `echo-${randomUUID()}`);
  }

  /**
   * Dispatch for `echo/transform`.
   * @param request - Validated request envelope (may be unparsed —
   *   the service parses it defensively).
   * @returns Completed run.
   */
  public async transform(request: unknown): Promise<EchoAgentRun> {
    const parsed = EchoTransformRequestSchema.parse(request);
    const runId = this.#idGenerator();
    const graphResult = await this.#graph.invoke({ text: parsed.text, mode: parsed.mode });
    const run: EchoAgentRun = {
      runId,
      tenantId: parsed.tenantId,
      text: parsed.text,
      mode: parsed.mode,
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
   * Dispatch for `echo/status`.
   * @param request - Validated status request envelope.
   * @returns The stored run.
   * @throws Error when the run does not exist.
   */
  public async status(request: unknown): Promise<EchoAgentRun> {
    const parsed = EchoStatusRequestSchema.parse(request);
    const run = await this.#repository.findById(parsed.runId);
    if (run === undefined) {
      throw new Error(`echo_agent run not found: ${parsed.runId}`);
    }
    return run;
  }
}
