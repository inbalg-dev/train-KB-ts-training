/**
 * Bedrock AgentCore Runtime entrypoint for the TS pod.
 *
 * AgentCore Runtime invokes a containerized agent via two HTTP routes:
 *
 * - `GET /ping` — lightweight liveness probe; must respond
 *   `{ status: "Healthy", time_of_last_update: <iso8601> }` with 200.
 * - `POST /invocations` — request/response invocation. The body is an
 *   opaque JSON object that this entrypoint routes through the same
 *   handler the Python pod uses
 *   (`va_op_alpha.runtime.agentcore_app.invoke_agentcore_payload`):
 *   - When the body is a JSON-RPC 2.0 envelope (`jsonrpc: "2.0"`,
 *     string `method`), it goes through the existing
 *     `createA2AJsonRpcHandlerWithExtensions` controller against the
 *     pod's agent registry, so `hello/say`, `echo/transform`, etc.
 *     Resolve identically to local `/jsonrpc` calls.
 *   - Otherwise the body is parsed as a flat invocation payload
 *     (see `parseInvocationPayload`) and handed to `InvocationService`
 *     for the deterministic warm-up flow used by the Python pod's
 *     certification harness.
 * @public
 * @remarks Loads `.env` via dotenv for local runs; in production the
 * container receives env vars directly.
 *
 * Mirrors the Python module one-for-one so the same AgentCore
 * Runtime invocation works against either pod.
 *
 * Safe to import as a library (`createAgentCoreRuntimeFastify`,
 * `invokeAgentCorePayload`) and runnable as a process
 * (`mainAgentCore`) — the bottom of the file invokes `mainAgentCore`
 * when this module is the process entrypoint.
 */
import 'dotenv/config';

import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';

import { InvocationService, parseInvocationPayload, toInvocationResultPayload } from '@application/invocation.js';
import type {
  InvocationHandler,
  InvocationOutcome,
  InvocationRequest,
  InvocationResultPayload,
} from '@application/invocation.js';
import { createA2AJsonRpcHandlerWithExtensions, createOrchestratorDispatch } from '@controllers/index.js';
import type {
  JsonRpcControllerHandler,
  JsonRpcControllerResponse,
  OrchestratorDispatchResult,
} from '@controllers/index.js';
import { OrchestratorEntryPoint } from '@orchestration/index.js';
import type { OrchestrationLlmProvider, OrchestrationLlmMessage } from '@orchestration/index.js';
import type { ProtocolJsonRpcRequest } from '@protocols/index.js';

import { createConfiguredLlmProvider } from '@adapters/index.js';
import { loadParsedConfigBundleFromFilesystem } from '@configs/index.js';
import type { LoadedConfigBundle } from '@configs/index.js';
import type { LlmProviderPort } from '@ports/index.js';
import { createAgentRegistry, type AgentRegistry } from '@/agents/index.js';
import {
  HelloAgentService,
  EchoAgentService,
  InfraValidateAgentService,
  S3AuditTool,
  PostgresSessionTool,
  buildHelloAgentOrchestrationEntry,
  buildEchoAgentOrchestrationEntry,
} from '@/agents/index.js';

const DEFAULT_PORT = 8080;
const DEFAULT_HOST = '0.0.0.0';
const DEFAULT_PROFILE_NAME = 'aws_agentcore';
const DEFAULT_BODY_LIMIT_BYTES = 1_048_576;
/**
 * Principal injected when the AgentCore Runtime invokes us.
 *
 * AgentCore Runtime authenticates the caller before our container is
 * even reached (via the runtime's own SigV4 / OAuth gating); by the
 * time the request hits `/invocations` we treat it as a trusted call
 * from the same tenant. The `operator` role unblocks the standard
 * `authorize` rule in `@policy` that gates `task:write` /
 * `task:read` actions.
 */
const AGENTCORE_PRINCIPAL = Object.freeze({
  id: 'agentcore-runtime',
  tenantId: 'tenant-a',
  roles: Object.freeze(['operator']),
});

/**
 * Health-probe response shape.
 *
 * AgentCore expects a `status` field (`Healthy` / `HealthyBusy`); we
 * also surface a deterministic `time_of_last_update` for log-driven
 * smoke tests.
 * @public
 */
export interface AgentCorePingResponse {
  readonly status: 'Healthy';
  readonly time_of_last_update: string;
}

/**
 * Options accepted by {@link createAgentCoreRuntimeFastify}.
 * @public
 */
export interface AgentCoreEntrypointOptions {
  /**
   * Pod-wide agent registry (defaults to `createAgentRegistry()`).
   *
   * Tests inject a deterministic registry; production leaves this
   * undefined and gets the same wiring as `src/server.ts`.
   */
  readonly agentRegistry?: AgentRegistry;
  /**
   * Default invocation handler used when the inbound payload is NOT
   * a JSON-RPC envelope. Defaults to a deterministic warm-up handler
   * that mirrors the Python pod's `_invoke_flow_payload` (returns a
   * `passed: true, route: "agentcore.smoke"` outcome).
   */
  readonly invocationHandler?: InvocationHandler;
  /**
   * Multi-agent orchestrator entry point. When provided,
   * `message/send` and `message/stream` without a `target_agent`
   * are routed through this orchestrator instead of per-agent dispatch.
   */
  readonly orchestrator?: OrchestratorEntryPoint;
  /**
   * Profile name surfaced as `profile` in the invocation result.
   * Defaults to `aws_agentcore` for parity with the Python pod.
   */
  readonly profileName?: string;
  /**
   * Body limit (bytes). Defaults to 1 MiB, matching `createRuntimeApp`.
   */
  readonly bodyLimitBytes?: number;
}

/**
 * Result returned by {@link invokeAgentCorePayload}.
 *
 * Either a JSON-RPC controller response (when the inbound body was a
 * JSON-RPC envelope) or a flat invocation result payload.
 * @public
 */
export type AgentCoreInvocationResponse = JsonRpcControllerResponse | InvocationResultPayload;

interface ResolvedDependencies {
  readonly agentRegistry: AgentRegistry;
  readonly invocationService: InvocationService;
  readonly jsonRpcHandler: JsonRpcControllerHandler;
}

/**
 * Bridges `LlmProviderPort` (chat-completion style) to the
 * orchestrator's simpler `OrchestrationLlmProvider` (messages → string).
 */
class OrchestrationLlmAdapter implements OrchestrationLlmProvider {
  readonly #provider: LlmProviderPort;
  readonly #model: string;

  constructor(provider: LlmProviderPort, model: string) {
    this.#provider = provider;
    this.#model = model;
  }

  async invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const response = await this.#provider.complete({
      model: this.#model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    });
    return response.content;
  }
}

const defaultInvocationHandler: InvocationHandler = (request: InvocationRequest): InvocationOutcome => ({
  passed: true,
  route: 'agentcore.smoke',
  response: `received: ${request.prompt}`,
  checkpoints: ['handler.invoked'],
  sources: [],
  contextStatus: 'ok',
});

function resolveDependencies(options: AgentCoreEntrypointOptions): ResolvedDependencies {
  const agentRegistry = options.agentRegistry ?? createAgentRegistry();
  const invocationService = new InvocationService({
    profileName: options.profileName ?? DEFAULT_PROFILE_NAME,
    handler: options.invocationHandler ?? defaultInvocationHandler,
  });

  const orchestratorDispatch = options.orchestrator
    ? createOrchestratorDispatch({ orchestrator: options.orchestrator })
    : undefined;

  const jsonRpcHandler: JsonRpcControllerHandler = createA2AJsonRpcHandlerWithExtensions(agentRegistry.methods, {
    dispatch: async (request: ProtocolJsonRpcRequest): Promise<unknown> => {
      if (orchestratorDispatch !== undefined) {
        const dispatchResult: OrchestratorDispatchResult = await orchestratorDispatch(request);
        if (dispatchResult.handled) {
          return dispatchResult.result;
        }
      }
      return agentRegistry.dispatch(request, {
        principal: {
          id: AGENTCORE_PRINCIPAL.id,
          tenantId: AGENTCORE_PRINCIPAL.tenantId,
          roles: [...AGENTCORE_PRINCIPAL.roles],
        },
      });
    },
  });
  return { agentRegistry, invocationService, jsonRpcHandler };
}

function isJsonRpcEnvelope(body: unknown): boolean {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return false;
  }
  const candidate = body as Readonly<Record<string, unknown>>;
  return candidate['jsonrpc'] === '2.0' && typeof candidate['method'] === 'string';
}

/**
 * Routes an AgentCore invocation payload through either the JSON-RPC
 * controller or the deterministic flow service.
 *
 * Same payload, same routing, same response shape across all callers.
 * @param payload - Raw JSON object body received from AgentCore.
 * @param options - Dependency overrides; production leaves them empty.
 * @returns JSON-RPC response or flat invocation result payload.
 * @public
 */
export async function invokeAgentCorePayload(
  payload: unknown,
  options: AgentCoreEntrypointOptions = {},
): Promise<AgentCoreInvocationResponse> {
  const { invocationService, jsonRpcHandler } = resolveDependencies(options);
  if (isJsonRpcEnvelope(payload)) {
    return jsonRpcHandler(payload);
  }
  const safePayload =
    payload !== null && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Readonly<Record<string, unknown>>)
      : {};
  const request = parseInvocationPayload(safePayload);
  const result = await invocationService.invoke(request);
  return toInvocationResultPayload(result);
}

/**
 * Builds a Fastify app that exposes the AgentCore Runtime contract
 * (`GET /ping`, `POST /invocations`).
 *
 * The returned app is `await`-ready — `await app.ready()` has already
 * been called.
 * @param options - Entrypoint options.
 * @returns Ready Fastify instance.
 * @public
 */
export async function createAgentCoreRuntimeFastify(
  options: AgentCoreEntrypointOptions = {},
): Promise<FastifyInstance> {
  const dependencies = resolveDependencies(options);
  const app = Fastify({
    bodyLimit: options.bodyLimitBytes ?? DEFAULT_BODY_LIMIT_BYTES,
    logger: false,
  });
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
      },
    },
    frameguard: { action: 'sameorigin' },
  });
  await app.register(cors, { origin: false, strictPreflight: true });

  app.get('/ping', () => buildPingResponse());

  app.post('/invocations', async (request, reply) => {
    reply.header('content-type', 'application/json');
    if (isJsonRpcEnvelope(request.body)) {
      return dependencies.jsonRpcHandler(request.body);
    }
    const safePayload =
      request.body !== null && typeof request.body === 'object' && !Array.isArray(request.body)
        ? (request.body as Readonly<Record<string, unknown>>)
        : {};
    const parsed = parseInvocationPayload(safePayload);
    const result = await dependencies.invocationService.invoke(parsed);
    return toInvocationResultPayload(result);
  });
  await app.ready();
  return app;
}

function buildPingResponse(): AgentCorePingResponse {
  return {
    status: 'Healthy',
    time_of_last_update: new Date().toISOString(),
  };
}

/**
 * Process entrypoint for the AgentCore container.
 *
 * Reads `PORT` / `HOST` / `VA_OP_ALPHA_PROFILE` from the environment
 * and starts a Fastify server bound to `0.0.0.0:8080` by default.
 * @returns Resolves when the server is listening.
 * @public
 */
export async function mainAgentCore(): Promise<void> {
  /* eslint-disable n/no-process-env -- Executable entrypoint reads deployment environment once at process start. */
  const env = process.env;
  /* eslint-enable n/no-process-env */
  const port = Number.parseInt(env['PORT'] ?? String(DEFAULT_PORT), 10);
  const host = env['HOST'] ?? DEFAULT_HOST;
  const profileName = env['VA_OP_ALPHA_PROFILE'] ?? DEFAULT_PROFILE_NAME;

  const containerDirectory = path.dirname(fileURLToPath(import.meta.url));
  const configCandidates: readonly string[] = [
    env['VA_OP_CONFIG_DIR'],
    path.resolve(containerDirectory, '..', 'config'),
    path.resolve(containerDirectory, '..', '..', 'config'),
  ].filter((candidate): candidate is string => typeof candidate === 'string' && candidate.length > 0);

  let loadedConfig: LoadedConfigBundle | undefined;
  for (const candidate of configCandidates) {
    try {
      loadedConfig = await loadParsedConfigBundleFromFilesystem(candidate);
      break;
    } catch {
      continue;
    }
  }
  if (loadedConfig === undefined) {
    throw new Error(`unable to load config bundle from candidates: ${configCandidates.join(', ')}`);
  }

  const llmProvider: LlmProviderPort = await createConfiguredLlmProvider({ env });
  const helloAgent = new HelloAgentService({ llmProvider });
  const echoAgent = new EchoAgentService();

  const s3Endpoint = env['SEAWEEDFS_S3_ENDPOINT'];
  const s3Bucket = env['AWS_ARTIFACT_BUCKET'];
  const pgHost = env['PG_HOST'];

  const s3AuditOptions: ConstructorParameters<typeof S3AuditTool>[0] = {
    forcePathStyle: s3Endpoint !== undefined,
    ...(s3Endpoint === undefined ? {} : { endpoint: s3Endpoint }),
    ...(s3Bucket === undefined ? {} : { bucket: s3Bucket }),
  };
  const s3Audit = s3Endpoint === undefined && s3Bucket === undefined ? undefined : new S3AuditTool(s3AuditOptions);

  const postgresSession = pgHost === undefined ? undefined : new PostgresSessionTool({ host: pgHost });

  const infraValidateAgent = new InfraValidateAgentService({
    ...(s3Audit === undefined ? {} : { s3Audit }),
    ...(postgresSession === undefined ? {} : { postgresSession }),
  });

  const agentRegistry = createAgentRegistry({ helloAgent, echoAgent, infraValidateAgent });

  const llmModel = env['VA_OP_ALPHA_LLM_MODEL'] ?? env['LLM_MODEL'] ?? 'us.anthropic.claude-sonnet-4-20250514-v1:0';
  const orchestrationLlm = new OrchestrationLlmAdapter(llmProvider, llmModel);
  const orchestrator = new OrchestratorEntryPoint({
    agents: [
      buildHelloAgentOrchestrationEntry({ service: helloAgent }),
      buildEchoAgentOrchestrationEntry({ service: echoAgent }),
    ],
    llmProvider: orchestrationLlm,
    model: llmModel,
  });

  const app = await createAgentCoreRuntimeFastify({ agentRegistry, profileName, orchestrator });

  await app.listen({ host, port });

  const fingerprint = createHash('sha256')
    .update([...agentRegistry.methods].toSorted().join('|'))
    .digest('hex')
    .slice(0, 12);
  console.log(
    JSON.stringify({
      event: 'agentcore.listening',
      host,
      port,
      profile: profileName,
      orchestrator: true,
      bundleSha256: loadedConfig.bundle.bundleSha256,
      agentName: loadedConfig.parsed.agentCard.agent.name,
      agentVersion: loadedConfig.parsed.agentCard.agent.version,
      agents: agentRegistry.agents.map((agent) => ({
        name: agent.name,
        version: agent.version,
      })),
      methods: [...agentRegistry.methods].toSorted(),
      methodsFingerprint: fingerprint,
    }),
  );

  const shutdown = async (): Promise<void> => {
    await app.close();
  };
  process.once('SIGINT', () => {
    void shutdown();
  });
  process.once('SIGTERM', () => {
    void shutdown();
  });
}

const isProcessEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isProcessEntrypoint) {
  try {
    await mainAgentCore();
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'agentcore.fatal',
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    // eslint-disable-next-line unicorn/no-process-exit -- CLI entrypoint: this file is invoked as `node dist/runtime/agentcoreEntrypoint.js` inside the AgentCore container.
    process.exit(1);
  }
}
