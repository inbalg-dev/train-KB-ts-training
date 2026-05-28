/**
 * Runtime barrel — app factory, health, events, routing, and orchestration.
 * @public
 */
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { LangGraphAgentWorkflow } from '@orchestration/index.js';
import type { LangGraphAgentRunRequest, LangGraphAgentRunResult } from '@orchestration/index.js';
import type { TenantId } from '@domain/index.js';

import { createA2AJsonRpcHandlerWithExtensions, createOrchestratorDispatch } from '@controllers/index.js';
import type { JsonRpcControllerHandler, OrchestratorDispatchResult } from '@controllers/index.js';
import type { OrchestratorEntryPoint } from '@orchestration/index.js';
import type { ProtocolJsonRpcRequest } from '@protocols/index.js';

export { AgentCoreRuntimeApp, AgentCoreUnavailableError, createAgentCoreRuntimeApp } from './agentcoreApp.js';
export { createAgentCoreRuntimeFastify, invokeAgentCorePayload, mainAgentCore } from './agentcoreEntrypoint.js';
export type {
  AgentCoreEntrypointOptions,
  AgentCoreInvocationResponse,
  AgentCorePingResponse,
} from './agentcoreEntrypoint.js';
export { createCompositeRegistry } from './compositeRegistry.js';
export {
  A2A_METHOD_AUTHENTICATED_EXTENDED_CARD,
  A2A_METHOD_PUSH_NOTIFICATION_DELETE,
  A2A_METHOD_PUSH_NOTIFICATION_GET,
  A2A_METHOD_PUSH_NOTIFICATION_LIST,
  A2A_METHOD_PUSH_NOTIFICATION_SET,
  A2A_METHOD_TASKS_CANCEL,
  A2A_METHOD_TASKS_RESUBSCRIBE,
  A2AWireError,
  createCanonicalA2aRegistry,
} from './canonicalA2aRegistry.js';
export type { AgentCardDocument, CanonicalA2aRegistryOptions } from './canonicalA2aRegistry.js';
export {
  ALLOWED_DURABLE_TRANSITIONS,
  DurableTaskState,
  InvalidTaskTransitionError,
  RuntimeTaskRepository,
  TERMINAL_DURABLE_STATES,
  WIRE_STATE_FROM_DURABLE,
  assertCanDurableTransition,
  canDurableTransition,
  wireStateFor,
} from './fsm.js';
export type {
  CreateRuntimeTaskOptions,
  DurableTaskStateValue,
  RuntimeTaskRecord,
  RuntimeTaskTransition,
  TransitionRuntimeTaskOptions,
} from './fsm.js';
export {
  InMemoryTracer,
  OTEL_ATTR_A2A_AGENT_ID,
  OTEL_ATTR_A2A_AGENT_VERSION,
  OTEL_ATTR_A2A_CONTEXT_ID,
  OTEL_ATTR_A2A_COST_USD,
  OTEL_ATTR_A2A_GUARDRAILS_FIRED,
  OTEL_ATTR_A2A_LATENCY_MS,
  OTEL_ATTR_A2A_METHOD,
  OTEL_ATTR_A2A_RISK_SCORE,
  OTEL_ATTR_A2A_RPC_ID,
  OTEL_ATTR_A2A_TASK_ID,
  OTEL_ATTR_A2A_TASK_STATE,
  OTEL_ATTR_A2A_TENANT_ID,
  OTEL_ATTR_A2A_TOKENS_INPUT,
  OTEL_ATTR_A2A_TOKENS_OUTPUT,
  TraceContext,
  assertSpanSequence,
  extractTraceContext,
  injectTraceContext,
} from './tracing.js';
export type { RuntimeSpan, TraceContextFromHeaders } from './tracing.js';
export {
  TaskService,
  type TaskCreateInput,
  type TaskExecutor,
  type TaskExecutorContext,
  type TaskGetInput,
  type TaskGetResult,
  type TaskRecord,
  type TaskResultRecord,
  type TaskServiceOptions,
} from './taskService.js';
export {
  TASKS_METHOD_CREATE,
  TASKS_METHOD_GET,
  TasksAuthorizationError,
  TasksCreateRequestSchema,
  TasksGetRequestSchema,
  createTasksRegistry,
  type TasksCreateRequest,
  type TasksGetRequest,
  type TasksRegistryOptions,
} from './tasksRegistry.js';
export type {
  AgentCoreInvokeInput,
  AgentCoreInvokeOutput,
  AgentCoreModuleLoader,
  BedrockAgentRuntimeClient,
  BedrockAgentRuntimeModule,
  AgentCoreRuntimeAppOptions,
  AgentCoreUnavailableKind,
} from './agentcoreApp.js';

export type { RuntimeAgentRegistry, RuntimeAuthenticatedPrincipal } from './registryTypes.js';
import type { RuntimeAgentRegistry, RuntimeAuthenticatedPrincipal } from './registryTypes.js';

/**
 * Bearer-token authenticator the runtime uses to gate `/jsonrpc`.
 *
 * Mirrors `@application/verifyBearerToken` but stays a function type
 * so the runtime layer never imports the application layer directly
 * (preserves the hexagonal boundary).
 * @public
 */
export type RuntimeBearerAuthenticator = (authorization: string | undefined) => RuntimeAuthenticatedPrincipal;

/**
 * Runtime app options.
 * @public
 */
export interface RuntimeAppOptions {
  readonly agentCard?: RuntimeAgentCard;
  readonly agentRegistry?: RuntimeAgentRegistry;
  readonly bearerAuthenticator?: RuntimeBearerAuthenticator;
  readonly bodyLimitBytes?: number;
  readonly bundleHash: string;
  readonly corsAllowedOrigins?: readonly string[];
  /**
   * Multi-agent orchestrator. When provided, `message/send` and
   * `message/stream` without a `target_agent` are routed through
   * the orchestrator instead of per-agent dispatch.
   */
  readonly orchestrator?: OrchestratorEntryPoint;
  readonly runtimeReady: boolean;
}

/**
 * Reference to a per-agent vertical-contract bundle the runtime
 * surfaces on the authenticated AgentCard.
 *
 * Structurally compatible with
 * `@application/AgentContractsReference` — declared here so the
 * runtime layer never imports the application layer directly
 * (preserves the hexagonal boundary).
 * @public
 */
export interface RuntimeAgentContractsReference {
  readonly agentName: string;
  readonly bundleSha256: string;
  readonly files: readonly {
    readonly relativePath: string;
    readonly contentSha256: string;
  }[];
}

/**
 * Runtime agent card.
 *
 * `contracts` carries the wire-level JSON-RPC method names exposed by
 * the pod (e.g. `tasks/create`). `contractsRef` carries the
 * content-addressed *vertical-contract bundle* per agent, loaded
 * from `src/agents/<name>/contracts/*.md` by the composition root.
 * The two fields cover unrelated concerns and intentionally do not
 * share a key.
 * @public
 */
export interface RuntimeAgentCard {
  readonly authentication?: unknown;
  readonly capabilities: readonly string[];
  readonly contracts?: readonly string[];
  readonly contractsRef?: readonly RuntimeAgentContractsReference[];
  readonly name?: string;
  readonly skills?: readonly unknown[];
  readonly version?: string;
}

/**
 * Public agent card view.
 * @public
 */
export interface PublicRuntimeAgentCard {
  readonly capabilities: readonly string[];
  readonly name: string;
  readonly version: string;
}

/**
 * Runtime health response.
 * @public
 */
export interface RuntimeHealth {
  readonly bundleHash: string;
  readonly runtime_ready: boolean;
  readonly status: 'ok';
}

/**
 * Runtime event.
 * @public
 */
export interface RuntimeEvent {
  readonly completionReason?: LangGraphAgentRunResult['completionReason'];
  readonly finalResponse?: string;
  readonly input?: string;
  readonly steps?: LangGraphAgentRunResult['steps'];
  readonly tenantId: string;
  readonly type: 'runtime.started' | 'runtime.completed';
}

/**
 * Runtime flow request.
 * @public
 */
export interface RuntimeFlowRequest {
  readonly input: string;
  readonly tenantId: string;
}

/**
 * Runtime flow result.
 * @public
 */
export interface RuntimeFlowResult {
  readonly completionReason: LangGraphAgentRunResult['completionReason'];
  readonly finalResponse: string;
  readonly routeKind: LangGraphAgentRunResult['routeKind'];
  readonly steps: LangGraphAgentRunResult['steps'];
  readonly tenantId: string;
}

/**
 * In-memory runtime event bus for local orchestration and tests.
 * @public
 */
export class RuntimeEventBus {
  readonly #events: RuntimeEvent[] = [];

  /**
   * Captured runtime events.
   * @returns Immutable event view.
   */
  public get events(): readonly RuntimeEvent[] {
    return this.#events;
  }

  /**
   * Emits a runtime event.
   * @param event - Event payload.
   * @returns Resolves when the event is captured.
   */
  public emit(event: RuntimeEvent): Promise<void> {
    this.#events.push(event);
    return Promise.resolve();
  }
}

/**
 * Runtime orchestrator options.
 * @public
 */
export interface RuntimeOrchestratorOptions {
  readonly events: RuntimeEventBus;
  readonly workflow?: {
    readonly run: (request: LangGraphAgentRunRequest) => Promise<LangGraphAgentRunResult>;
  };
}

/**
 * Single-agent LangGraph runtime orchestrator.
 *
 * Drives one {@link LangGraphAgentWorkflow} (the
 * `prepare → reason → act → observe → finalize` ReAct loop) per call.
 * This is the runtime's *legacy* orchestration path: a single agent,
 * a tool catalog, and a step budget.
 *
 * For multi-agent planning (plan, execute_agents, agent_runner,
 * evaluate, format_output), use `OrchestratorEntryPoint` from
 * `@orchestration/index.js` instead. The two are intentionally
 * independent — `RuntimeOrchestrator` does NOT delegate to
 * `OrchestratorEntryPoint`.
 * @public
 */
export class RuntimeOrchestrator {
  readonly #events: RuntimeEventBus;
  readonly #workflow: {
    readonly run: (request: LangGraphAgentRunRequest) => Promise<LangGraphAgentRunResult>;
  };

  /**
   * Creates a runtime orchestrator.
   * @param options - Orchestrator options.
   */
  public constructor(options: RuntimeOrchestratorOptions) {
    this.#events = options.events;
    this.#workflow = options.workflow ?? new LangGraphAgentWorkflow();
  }

  /**
   * Runs the default LangGraph agent flow.
   * @param request - Flow request.
   * @returns Flow result.
   */
  public async run(request: RuntimeFlowRequest): Promise<RuntimeFlowResult> {
    await this.#events.emit({
      input: request.input,
      tenantId: request.tenantId,
      type: 'runtime.started',
    });
    const result = await this.#workflow.run({
      input: request.input,
      tenantId: request.tenantId as TenantId,
    });
    await this.#events.emit({
      completionReason: result.completionReason,
      finalResponse: result.finalResponse,
      steps: result.steps,
      tenantId: request.tenantId,
      type: 'runtime.completed',
    });

    return {
      ...result,
      tenantId: result.tenantId,
    };
  }
}

/**
 * Creates the Fastify runtime app.
 * @param options - Runtime app options.
 * @returns Ready Fastify instance.
 */
export async function createRuntimeApp(options: RuntimeAppOptions): Promise<FastifyInstance> {
  const corsAllowedOrigins =
    options.corsAllowedOrigins === undefined ? new Set<string>() : new Set(options.corsAllowedOrigins);
  const app = Fastify({
    bodyLimit: options.bodyLimitBytes ?? 1_048_576,
    logger: false,
  });
  const health: RuntimeHealth = {
    bundleHash: options.bundleHash,
    runtime_ready: options.runtimeReady,
    status: 'ok',
  };
  const agentCard = options.agentCard ?? {
    capabilities: ['tasks', 'rca-codefix'],
    name: 'va-op-alpha-ts',
    version: '0.0.0',
  };

  app.addHook('onRequest', (request, reply, done) => {
    const origin = request.headers.origin;

    if (request.method === 'OPTIONS' && origin !== undefined && !corsAllowedOrigins.has(origin)) {
      reply.code(403).send({ error: 'origin_forbidden' });
      return;
    }

    done();
  });
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
      },
    },
    frameguard: { action: 'sameorigin' },
  });
  await app.register(cors, {
    origin: [...corsAllowedOrigins],
    strictPreflight: true,
  });
  app.get('/health', () => health);
  app.get('/.well-known/agent.json', (request) =>
    request.headers.authorization === undefined ? toPublicAgentCard(agentCard) : agentCard,
  );

  app.post('/jsonrpc', async (request, reply) => {
    reply.header('content-type', 'application/json');

    if (options.agentRegistry === undefined) {
      return { ok: true };
    }

    let principal: RuntimeAuthenticatedPrincipal;
    if (options.bearerAuthenticator === undefined) {
      principal = { id: 'anonymous', tenantId: 'anonymous', roles: [] };
    } else {
      const authorization = request.headers.authorization;
      try {
        if (typeof authorization !== 'string' || authorization.length === 0) {
          throw new Error('missing bearer token');
        }
        principal = options.bearerAuthenticator(authorization);
      } catch (error) {
        reply.code(401);
        return {
          jsonrpc: '2.0' as const,
          // eslint-disable-next-line unicorn/no-null -- JSON-RPC 2.0 requires null id when no envelope is parseable.
          id: null,
          error: {
            code: -32_001,
            message: error instanceof Error ? error.message : 'unauthorized',
          },
        };
      }
    }

    const handler = buildJsonRpcHandler(options.agentRegistry, principal, options.orchestrator);
    return handler(request.body);
  });
  await app.ready();

  return app;
}

function buildJsonRpcHandler(
  registry: RuntimeAgentRegistry,
  principal: RuntimeAuthenticatedPrincipal,
  orchestrator?: OrchestratorEntryPoint,
): (body: unknown) => Promise<unknown> {
  const orchDispatch = orchestrator ? createOrchestratorDispatch({ orchestrator }) : undefined;

  const handler: JsonRpcControllerHandler = createA2AJsonRpcHandlerWithExtensions(registry.methods, {
    dispatch: async (request: ProtocolJsonRpcRequest): Promise<unknown> => {
      if (orchDispatch !== undefined) {
        const dispatchResult: OrchestratorDispatchResult = await orchDispatch(request);
        if (dispatchResult.handled) {
          return dispatchResult.result;
        }
      }
      return registry.dispatch(request, { principal });
    },
  });
  return (body: unknown): Promise<unknown> => handler(body);
}

function toPublicAgentCard(agentCard: RuntimeAgentCard): PublicRuntimeAgentCard {
  return {
    capabilities: agentCard.capabilities,
    name: agentCard.name ?? 'va-op-alpha-ts',
    version: agentCard.version ?? '0.0.0',
  };
}
