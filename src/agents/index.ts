/**
 * Pod-wide agent registry.
 *
 * Every agent registered here contributes its A2A JSON-RPC method
 * namespace and a dispatcher branch. The runtime app composes these
 * into the single `/jsonrpc` entrypoint and surfaces the union of
 * skills in the AgentCard.
 *
 * The dispatcher is wrapped in the pod-wide policy chain
 * (`@policy/LayeredGuardrailChain` + `@policy/authorize`) so every
 * agent method gets a per-call authorization decision before its
 * application service runs. The action mapping per method is declared
 * inline; the runtime supplies the authenticated `Principal`.
 *
 * Adding a new agent is two steps:
 *
 * 1. Add a new sub-module under `src/agents/<name>/` following the
 *    strict skeleton (constants, application, certification, tools,
 *    contracts).
 * 2. Append it to {@link createAgentRegistry} below — its
 *    `A2A_METHOD_NAMESPACE`, dispatcher branch, and action mapping
 *    wire in automatically.
 * @public
 */
import { Action, LayeredGuardrailChain } from '@policy/index.js';
import type { AuditSinkPort } from '@ports/index.js';
import type { ProtocolJsonRpcRequest } from '@protocols/index.js';

import {
  A2A_METHOD_SAY as HELLO_AGENT_METHOD_SAY,
  A2A_METHOD_STATUS as HELLO_AGENT_METHOD_STATUS,
  AGENT_NAME as HELLO_AGENT_NAME,
  AGENT_SKILL as HELLO_AGENT_SKILL,
  AGENT_VERSION as HELLO_AGENT_VERSION,
  HelloAgentService,
  HelloSayRequestSchema,
  HelloStatusRequestSchema,
} from './hello_agent/index.js';
import {
  A2A_METHOD_TRANSFORM as ECHO_AGENT_METHOD_TRANSFORM,
  A2A_METHOD_STATUS as ECHO_AGENT_METHOD_STATUS,
  AGENT_NAME as ECHO_AGENT_NAME,
  AGENT_SKILL as ECHO_AGENT_SKILL,
  AGENT_VERSION as ECHO_AGENT_VERSION,
  EchoAgentService,
  EchoTransformRequestSchema,
  EchoStatusRequestSchema,
} from './echo_agent/index.js';
import {
  A2A_METHOD_START as INFRA_VALIDATE_METHOD_START,
  A2A_METHOD_STATUS as INFRA_VALIDATE_METHOD_STATUS,
  AGENT_NAME as INFRA_VALIDATE_NAME,
  AGENT_SKILL as INFRA_VALIDATE_SKILL,
  AGENT_VERSION as INFRA_VALIDATE_VERSION,
  InfraValidateAgentService,
  InfraValidateStartRequestSchema,
  InfraValidateStatusRequestSchema,
} from './infra_validate/index.js';

// Each agent's constants module re-exports overlapping symbol names
// (`AGENT_NAME`, `AGENT_VERSION`, `A2A_METHOD_STATUS`,
// `A2A_METHOD_NAMESPACE`, `AGENT_SKILL`, `DEFAULT_SCOPES`,
// `DEFAULT_TIMEOUT_SECONDS`). Callers that need the per-agent
// constants MUST import from the per-agent barrel
// (`@/agents/<name>/index.js`) — the namespaced re-exports below
// surface those constants under a per-agent alias so existing
// consumers of `@/agents` can still resolve them.
//
// The non-overlapping, agent-specific service / schema / class
// re-exports below preserve the original `@/agents` flat surface
// for `HelloAgentService`, `EchoAgentService`, etc.
export * as helloAgent from './hello_agent/index.js';
export * as echoAgent from './echo_agent/index.js';
export * as infraValidateAgent from './infra_validate/index.js';
export {
  HelloAgentService,
  InMemoryHelloAgentRunRepository,
  HelloSayRequestSchema,
  HelloStatusRequestSchema,
  buildHelloAgentGraph,
  runHelloAgentCertification,
  HelloAgentOrchestrationService,
  buildHelloAgentOrchestrationEntry,
  buildHelloAgentOrchestrationSummary,
  parseSayRequest,
  A2AHelloAgentOrchestrationService,
  buildA2AHelloAgentOrchestrationEntry,
  toHelloAgentRun,
} from './hello_agent/index.js';
export type {
  HelloAgentArtifactRecord,
  HelloAgentRun,
  HelloAgentRunRepository,
  HelloAgentServiceOptions,
  HelloSayRequest,
  HelloStatusRequest,
  HelloTone,
  HelloAgentCertificationResult,
  HelloAgentOrchestrationServiceOptions,
  A2AHelloAgentOrchestrationServiceOptions,
  A2ATransport,
} from './hello_agent/index.js';
export {
  EchoAgentService,
  InMemoryEchoAgentRunRepository,
  EchoTransformRequestSchema,
  EchoStatusRequestSchema,
  buildEchoAgentGraph,
  applyTransform,
  runEchoAgentCertification,
  EchoAgentOrchestrationService,
  buildEchoAgentOrchestrationEntry,
  buildEchoAgentOrchestrationSummary,
  parseTransformRequest,
} from './echo_agent/index.js';
export type {
  EchoAgentRun,
  EchoAgentRunRepository,
  EchoAgentServiceOptions,
  EchoTransformRequest,
  EchoStatusRequest,
  EchoMode,
  EchoAgentCertificationResult,
  EchoAgentOrchestrationServiceOptions,
} from './echo_agent/index.js';
export {
  InfraValidateAgentService,
  InMemoryInfraValidateRunRepository,
  InMemoryS3AuditStub,
  InMemoryPostgresSessionStub,
  InfraValidateStartRequestSchema,
  InfraValidateStatusRequestSchema,
  buildInfraValidateGraph,
  runInfraValidateCertification,
  INFRA_VALIDATE_AGENT_TOOL_NAMES,
  S3AuditTool,
  PostgresSessionTool,
} from './infra_validate/index.js';
export type {
  InfraValidateAgentRun,
  InfraValidateRunRepository,
  InfraValidateAgentServiceOptions,
  InfraValidateStartRequest,
  InfraValidateStatusRequest,
  InfraValidateStatusResult,
  InfraValidateCertificationResult,
  S3AuditPort,
  PostgresSessionPort,
  S3AuditToolOptions,
  PostgresSessionToolOptions,
  SessionExecutionRecord,
} from './infra_validate/index.js';

/**
 * AgentCard skill descriptor as advertised in `/.well-known/agent.json`.
 * @public
 */
export interface AgentRegistrySkill {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

/**
 * Authenticated principal forwarded by the runtime to the dispatcher.
 *
 * Structurally compatible with `@policy/Principal`.
 * @public
 */
export interface AgentDispatchPrincipal {
  readonly id: string;
  readonly tenantId: string;
  readonly roles: readonly string[];
}

/**
 * Per-call dispatch context.
 * @public
 */
export interface AgentDispatchContext {
  readonly principal: AgentDispatchPrincipal;
}

/**
 * Aggregated registry returned by {@link createAgentRegistry}.
 * @public
 */
export interface AgentRegistry {
  readonly agents: readonly {
    readonly name: string;
    readonly version: string;
    readonly methods: ReadonlySet<string>;
    readonly skill: AgentRegistrySkill;
  }[];
  readonly methods: ReadonlySet<string>;
  readonly skills: readonly AgentRegistrySkill[];
  readonly capabilities: readonly string[];
  readonly dispatch: (request: ProtocolJsonRpcRequest, context: AgentDispatchContext) => Promise<unknown>;
}

/**
 * Options accepted by {@link createAgentRegistry}.
 *
 * Each agent service is optional so tests can inject deterministic
 * stand-ins. Production callers leave them undefined and get the
 * default in-memory wiring.
 * @public
 */
export interface AgentRegistryOptions {
  readonly helloAgent?: HelloAgentService;
  readonly echoAgent?: EchoAgentService;
  readonly infraValidateAgent?: InfraValidateAgentService;
  /**
   * Optional audit sink wired into the policy chain so allow/deny
   * decisions get appended to the pod's hash-chained audit trail.
   */
  readonly auditSink?: AuditSinkPort;
}

/**
 * Per-method authorization-action mapping.
 *
 * `*\/say` and `*\/transform` register a new run (write); `*\/status`
 * is a read-only inspection.
 */
const METHOD_ACTIONS: Readonly<Record<string, Action>> = Object.freeze({
  [HELLO_AGENT_METHOD_SAY]: Action.TaskWrite,
  [HELLO_AGENT_METHOD_STATUS]: Action.TaskRead,
  [ECHO_AGENT_METHOD_TRANSFORM]: Action.TaskWrite,
  [ECHO_AGENT_METHOD_STATUS]: Action.TaskRead,
  [INFRA_VALIDATE_METHOD_START]: Action.TaskWrite,
  [INFRA_VALIDATE_METHOD_STATUS]: Action.TaskRead,
});

/**
 * JSON-RPC error codes for policy decisions.
 * Reuses the A2A reserved codes from `@schemas/a2a` (kept inline to
 * avoid a runtime dep on the schemas barrel).
 */
const ERROR_CODE_FORBIDDEN = -32_002;

/**
 * Dispatcher-level authorization error surfaced to the JSON-RPC controller.
 * @public
 */
export class AgentAuthorizationError extends Error {
  readonly code: number;
  readonly action: Action;
  readonly reason: string;

  /**
   * Creates an authorization error.
   * @param action - The denied action.
   * @param reason - Reason returned by the guardrail chain.
   */
  public constructor(action: Action, reason: string) {
    super(`agent dispatch denied: ${action} (${reason})`);
    this.name = 'AgentAuthorizationError';
    this.code = ERROR_CODE_FORBIDDEN;
    this.action = action;
    this.reason = reason;
  }
}

/**
 * Builds the pod-wide agent registry.
 * @param options - Optional service overrides for tests.
 * @returns Registry exposing methods, skills, and a JSON-RPC dispatcher.
 * @public
 */
export function createAgentRegistry(options: AgentRegistryOptions = {}): AgentRegistry {
  const helloAgent = options.helloAgent ?? new HelloAgentService();
  const echoAgent = options.echoAgent ?? new EchoAgentService();
  const infraValidateAgent = options.infraValidateAgent ?? new InfraValidateAgentService();
  const helloMethods: ReadonlySet<string> = Object.freeze(
    new Set<string>([HELLO_AGENT_METHOD_SAY, HELLO_AGENT_METHOD_STATUS]),
  );
  const echoMethods: ReadonlySet<string> = Object.freeze(
    new Set<string>([ECHO_AGENT_METHOD_TRANSFORM, ECHO_AGENT_METHOD_STATUS]),
  );
  const infraValidateMethods: ReadonlySet<string> = Object.freeze(
    new Set<string>([INFRA_VALIDATE_METHOD_START, INFRA_VALIDATE_METHOD_STATUS]),
  );
  const agents: AgentRegistry['agents'] = Object.freeze([
    Object.freeze({
      name: HELLO_AGENT_NAME,
      version: HELLO_AGENT_VERSION,
      methods: helloMethods,
      skill: HELLO_AGENT_SKILL,
    }),
    Object.freeze({
      name: ECHO_AGENT_NAME,
      version: ECHO_AGENT_VERSION,
      methods: echoMethods,
      skill: ECHO_AGENT_SKILL,
    }),
    Object.freeze({
      name: INFRA_VALIDATE_NAME,
      version: INFRA_VALIDATE_VERSION,
      methods: infraValidateMethods,
      skill: INFRA_VALIDATE_SKILL,
    }),
  ]);
  const methods = Object.freeze(new Set<string>(agents.flatMap((agent) => [...agent.methods])));
  const skills = Object.freeze(agents.map((agent) => agent.skill));
  const capabilities = Object.freeze(['tasks', ...agents.map((agent) => agent.skill.id)]);
  const guardrailChain = new LayeredGuardrailChain(
    [],
    options.auditSink === undefined ? {} : { auditSink: options.auditSink },
  );

  const dispatch = async (request: ProtocolJsonRpcRequest, context: AgentDispatchContext): Promise<unknown> => {
    const action = METHOD_ACTIONS[request.method];
    if (action === undefined) {
      throw new Error(`Unhandled A2A method for agent registry: ${request.method}`);
    }

    const tenantId = extractTenantIdFromParameters(request.params) ?? context.principal.tenantId;
    const decision = await guardrailChain.evaluate({
      action,
      principal: {
        id: context.principal.id,
        tenantId: context.principal.tenantId,
        roles: context.principal.roles,
      },
      resource: {
        id: request.method,
        tenantId,
        type: 'task',
      },
    });

    if (!decision.allowed) {
      throw new AgentAuthorizationError(action, decision.reason ?? 'denied');
    }

    switch (request.method) {
      case HELLO_AGENT_METHOD_SAY: {
        const parsed = HelloSayRequestSchema.parse(request.params ?? {});
        return helloAgent.say(parsed);
      }
      case HELLO_AGENT_METHOD_STATUS: {
        const parsed = HelloStatusRequestSchema.parse(request.params ?? {});
        return helloAgent.status(parsed);
      }
      case ECHO_AGENT_METHOD_TRANSFORM: {
        const parsed = EchoTransformRequestSchema.parse(request.params ?? {});
        return echoAgent.transform(parsed);
      }
      case ECHO_AGENT_METHOD_STATUS: {
        const parsed = EchoStatusRequestSchema.parse(request.params ?? {});
        return echoAgent.status(parsed);
      }
      case INFRA_VALIDATE_METHOD_START: {
        const parsed = InfraValidateStartRequestSchema.parse(request.params ?? {});
        return infraValidateAgent.start(parsed);
      }
      case INFRA_VALIDATE_METHOD_STATUS: {
        const parsed = InfraValidateStatusRequestSchema.parse(request.params ?? {});
        return infraValidateAgent.status(parsed);
      }
      default: {
        throw new Error(`Unhandled A2A method for agent registry: ${request.method}`);
      }
    }
  };

  return {
    agents,
    methods,
    skills,
    capabilities,
    dispatch,
  };
}

function extractTenantIdFromParameters(parameters: unknown): string | undefined {
  if (parameters === null || typeof parameters !== 'object') {
    return undefined;
  }
  const tenantId = (parameters as { readonly tenantId?: unknown }).tenantId;
  return typeof tenantId === 'string' && tenantId.length > 0 ? tenantId : undefined;
}
