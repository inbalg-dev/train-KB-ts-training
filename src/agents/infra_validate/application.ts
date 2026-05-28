/**
 * Application layer for the `infra_validate` agent.
 *
 * Implements the protocol-neutral `InfraValidateAgentService` the
 * JSON-RPC dispatcher invokes, plus a deterministic 2-node LangGraph
 * (`validate` → `persist`) that exercises S3 (audit log) and
 * PostgreSQL (session persistence) infrastructure in a single
 * lifecycle call.
 *
 * Port of the Python `InfraValidateService`. No I/O, no globals, no
 * side effects at import time — external surfaces belong under
 * `tools/<surface>.ts`.
 * @public
 */
import { createHash, randomUUID } from 'node:crypto';

import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';

import { AGENT_NAME, AGENT_VERSION } from './constants.js';

// ---------------------------------------------------------------------------
// Request schemas
// ---------------------------------------------------------------------------

/**
 * Schema for the `infra-validate/start` JSON-RPC params.
 * @public
 */
export const InfraValidateStartRequestSchema = z.object({
  tenantId: z.string().min(1).default('tenant-a'),
  input: z.string().min(1),
});

/**
 * Validated `infra-validate/start` request.
 * @public
 */
export type InfraValidateStartRequest = z.infer<typeof InfraValidateStartRequestSchema>;

/**
 * Schema for `infra-validate/status` JSON-RPC params.
 * @public
 */
export const InfraValidateStatusRequestSchema = z.object({
  runId: z.string().min(1).optional(),
});

/**
 * Validated `infra-validate/status` request.
 * @public
 */
export type InfraValidateStatusRequest = z.infer<typeof InfraValidateStatusRequestSchema>;

// ---------------------------------------------------------------------------
// Run record
// ---------------------------------------------------------------------------

/**
 * The result returned by a single lifecycle run.
 * @public
 */
export interface InfraValidateAgentRun {
  readonly runId: string;
  readonly tenantId: string;
  readonly inputHash: string;
  readonly output: string;
  readonly auditKey: string;
  readonly state: 'completed';
  readonly nodeTrace: readonly string[];
  readonly agentName: typeof AGENT_NAME;
  readonly agentVersion: typeof AGENT_VERSION;
  readonly completedAt: string;
}

// ---------------------------------------------------------------------------
// Tool ports (injectable for testing)
// ---------------------------------------------------------------------------

/**
 * Port for the S3 audit-log writer. Matches `S3AuditTool.writeAuditLog`.
 * @public
 */
export interface S3AuditPort {
  writeAuditLog: (sessionId: string, inputText: string, outputText: string) => Promise<string>;
}

/**
 * Port for the PostgreSQL session tool.
 * @public
 */
export interface PostgresSessionPort {
  persistSession: (sessionId: string, inputHash: string, output: string, cacheHit: boolean) => Promise<void>;
  getLastExecution: () => Promise<
    { readonly session_id: string; readonly executed_at: Date; readonly cache_hit: boolean } | undefined
  >;
}

// ---------------------------------------------------------------------------
// LangGraph
// ---------------------------------------------------------------------------

const InfraValidateGraphState = Annotation.Root({
  input: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  inputHash: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  output: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  auditKey: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  sessionId: Annotation<string>({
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
export interface InfraValidateGraphStateValues {
  readonly input: string;
  readonly inputHash: string;
  readonly output: string;
  readonly auditKey: string;
  readonly sessionId: string;
  readonly trace: readonly string[];
}

/**
 * Compiled LangGraph as exposed to callers.
 * @public
 */
export interface InfraValidateCompiledGraph {
  readonly invoke: (input: { input: string; sessionId: string }) => Promise<InfraValidateGraphStateValues>;
}

/**
 * Options for {@link buildInfraValidateGraph}.
 * @public
 */
export interface BuildInfraValidateGraphOptions {
  readonly s3Audit: S3AuditPort;
  readonly postgresSession: PostgresSessionPort;
}

function hashInput(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/**
 * Builds and compiles the `infra_validate` LangGraph.
 *
 * Two nodes:
 * - `validateNode` — hashes input, computes output, writes S3 audit log.
 * - `persistNode` — persists session to PostgreSQL.
 * @param options - Injected tool ports.
 * @returns Compiled LangGraph instance ready to `invoke`.
 * @public
 */
export function buildInfraValidateGraph(options: BuildInfraValidateGraphOptions): InfraValidateCompiledGraph {
  const { s3Audit, postgresSession } = options;

  const graph = new StateGraph(InfraValidateGraphState)
    .addNode('validateNode', async (state) => {
      const hash = hashInput(state.input);
      const now = new Date();
      const output = `validated at ${now.toISOString()} for input=${hash.slice(0, 8)}`;
      const auditKey = await s3Audit.writeAuditLog(state.sessionId, state.input, output);
      return { inputHash: hash, output, auditKey, trace: ['validate'] };
    })
    .addNode('persistNode', async (state) => {
      await postgresSession.persistSession(state.sessionId, state.inputHash, state.output, false);
      return { trace: ['persist'] };
    })
    .addEdge(START, 'validateNode')
    .addEdge('validateNode', 'persistNode')
    .addEdge('persistNode', END);

  const compiled = graph.compile();

  return {
    invoke: async (input): Promise<InfraValidateGraphStateValues> => {
      const result = (await compiled.invoke({
        input: input.input,
        sessionId: input.sessionId,
      })) as InfraValidateGraphStateValues;
      return result;
    },
  };
}

// ---------------------------------------------------------------------------
// Run repository
// ---------------------------------------------------------------------------

/**
 * Run table abstraction.
 * @public
 */
export interface InfraValidateRunRepository {
  save: (run: InfraValidateAgentRun) => Promise<void>;
  findById: (runId: string) => Promise<InfraValidateAgentRun | undefined>;
}

/**
 * In-memory run repository for tests, smoke runs, and the default service.
 * @public
 */
export class InMemoryInfraValidateRunRepository implements InfraValidateRunRepository {
  readonly #runs = new Map<string, InfraValidateAgentRun>();

  /**
   * Persists a run record.
   * @param run - The run to store.
   * @returns Resolves when the run is stored.
   */
  public save(run: InfraValidateAgentRun): Promise<void> {
    this.#runs.set(run.runId, run);
    return Promise.resolve();
  }

  /**
   * Retrieves a run by its identifier.
   * @param runId - The run identifier to look up.
   * @returns The matching run, or `undefined`.
   */
  public findById(runId: string): Promise<InfraValidateAgentRun | undefined> {
    return Promise.resolve(this.#runs.get(runId));
  }
}

// ---------------------------------------------------------------------------
// In-memory tool stubs (for tests and default wiring)
// ---------------------------------------------------------------------------

/**
 * In-memory S3 audit stub that records calls without real I/O.
 * @public
 */
export class InMemoryS3AuditStub implements S3AuditPort {
  readonly entries: { sessionId: string; inputText: string; outputText: string; key: string }[] = [];

  /**
   * Records an audit log entry and returns the object key.
   * @param sessionId - Session identifier.
   * @param inputText - Raw input text.
   * @param outputText - Output text.
   * @returns The generated object key.
   */
  public writeAuditLog(sessionId: string, inputText: string, outputText: string): Promise<string> {
    const key = `audit-logs/infra_validate/${sessionId}_stub.log`;
    this.entries.push({ sessionId, inputText, outputText, key });
    return Promise.resolve(key);
  }
}

/**
 * In-memory PostgreSQL session stub that records calls without real I/O.
 * @public
 */
export class InMemoryPostgresSessionStub implements PostgresSessionPort {
  readonly sessions: {
    sessionId: string;
    inputHash: string;
    output: string;
    cacheHit: boolean;
    executedAt: Date;
  }[] = [];

  /**
   * Records a session execution.
   * @param sessionId - Session identifier.
   * @param inputHash - SHA-256 hash of the input.
   * @param output - Computed output string.
   * @param cacheHit - Whether the result came from cache.
   * @returns Resolves when the record is stored.
   */
  public persistSession(sessionId: string, inputHash: string, output: string, cacheHit: boolean): Promise<void> {
    this.sessions.push({
      sessionId,
      inputHash,
      output,
      cacheHit,
      executedAt: new Date(),
    });
    return Promise.resolve();
  }

  /**
   * Returns the most recent session execution record.
   * @returns The latest session row, or `undefined` when none exist.
   */
  public getLastExecution(): Promise<
    { readonly session_id: string; readonly executed_at: Date; readonly cache_hit: boolean } | undefined
  > {
    const last = this.sessions.at(-1);
    const row = last && {
      session_id: last.sessionId,
      executed_at: last.executedAt,
      cache_hit: last.cacheHit,
    };
    return Promise.resolve(row);
  }
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

/**
 * Construction options for {@link InfraValidateAgentService}.
 * @public
 */
export interface InfraValidateAgentServiceOptions {
  readonly graph?: InfraValidateCompiledGraph;
  readonly repository?: InfraValidateRunRepository;
  readonly clock?: () => Date;
  readonly idGenerator?: () => string;
  readonly s3Audit?: S3AuditPort;
  readonly postgresSession?: PostgresSessionPort;
}

/**
 * Protocol-neutral application service exercised by the JSON-RPC
 * dispatcher. Wraps the compiled LangGraph so callers do not depend
 * on LangGraph types directly.
 * @public
 */
export class InfraValidateAgentService {
  readonly #graph: InfraValidateCompiledGraph;
  readonly #repository: InfraValidateRunRepository;
  readonly #clock: () => Date;
  readonly #idGenerator: () => string;
  readonly #postgresSession: PostgresSessionPort;

  /**
   * Creates the service, falling back to in-memory stubs when tools are not injected.
   * @param options - Service construction options.
   */
  public constructor(options: InfraValidateAgentServiceOptions = {}) {
    const s3Audit = options.s3Audit ?? new InMemoryS3AuditStub();
    const postgresSession = options.postgresSession ?? new InMemoryPostgresSessionStub();
    this.#graph = options.graph ?? buildInfraValidateGraph({ s3Audit, postgresSession });
    this.#repository = options.repository ?? new InMemoryInfraValidateRunRepository();
    this.#clock = options.clock ?? ((): Date => new Date());
    this.#idGenerator = options.idGenerator ?? ((): string => `iv-${randomUUID()}`);
    this.#postgresSession = postgresSession;
  }

  /**
   * Dispatch for `infra-validate/start`.
   *
   * Full lifecycle: hash input → write S3 audit log → persist PG
   * session → return result.
   * @param request - Validated (or raw) start request.
   * @returns Completed run.
   */
  public async start(request: unknown): Promise<InfraValidateAgentRun> {
    const parsed = InfraValidateStartRequestSchema.parse(request);
    const runId = this.#idGenerator();
    const graphResult = await this.#graph.invoke({
      input: parsed.input,
      sessionId: runId,
    });

    const run: InfraValidateAgentRun = {
      runId,
      tenantId: parsed.tenantId,
      inputHash: graphResult.inputHash,
      output: graphResult.output,
      auditKey: graphResult.auditKey,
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
   * Dispatch for `infra-validate/status`.
   *
   * Returns agent health and the last execution from PostgreSQL.
   * When `runId` is provided, looks up that specific run instead.
   * @param request - Validated (or raw) status request.
   * @returns Agent health + last execution information.
   */
  public async status(request: unknown): Promise<InfraValidateStatusResult> {
    const parsed = InfraValidateStatusRequestSchema.parse(request);

    if (parsed.runId !== undefined) {
      const run = await this.#repository.findById(parsed.runId);
      if (run === undefined) {
        throw new Error(`infra_validate run not found: ${parsed.runId}`);
      }
      return {
        agent: AGENT_NAME,
        healthy: true,
        run,
      };
    }

    const last = await this.#postgresSession.getLastExecution();
    return {
      agent: AGENT_NAME,
      healthy: true,
      lastExecution: last
        ? {
            sessionId: last.session_id,
            executedAt: last.executed_at.toISOString(),
            cacheHit: last.cache_hit,
          }
        : undefined,
    };
  }
}

/**
 * Result shape returned by `infra-validate/status`.
 * @public
 */
export interface InfraValidateStatusResult {
  readonly agent: typeof AGENT_NAME;
  readonly healthy: boolean;
  readonly run?: InfraValidateAgentRun | undefined;
  readonly lastExecution?:
    | {
        readonly sessionId: string;
        readonly executedAt: string;
        readonly cacheHit: boolean;
      }
    | undefined;
}
