/**
 * Native Bedrock AgentCore Registry helpers.
 *
 * Pure functions; the only I/O they perform is reading the AgentCore
 * CLI's `deployed-state.json` from disk via {@link loadDeployedResources}.
 *
 * They produce two artefacts:
 *
 * 1. A publishable A2A {@link PublishableAgentCard} — the JSON-serialisable
 *    AgentCard the pod advertises to the AWS Bedrock AgentCore Registry.
 *    Spec-faithful A2A v0.3.x: `name`, `description`, `url`, `version`,
 *    `protocolVersion`, `capabilities.extensions[]`, `defaultInputModes`,
 *    `defaultOutputModes`, `skills[]`, `securitySchemes`, `security`,
 *    `provider`, `documentationUrl`, `preferredTransport`,
 *    `additionalInterfaces`, `supportsAuthenticatedExtendedCard`, plus
 *    the `x-va-op-alpha` vendor block with `agentcore` resource ARNs.
 * 2. An {@link AgentCoreRegistryRecordRequest} — the `descriptorType=A2A`
 *    `create-registry-record` input the publish script feeds to
 *    `aws bedrock-agentcore-control create-registry-record`.
 *
 * The actual AWS calls live in `scripts/ops/publishAgentcoreRegistry.ts`;
 * this module stays AWS-SDK-free so it remains trivially unit-testable.
 * @public
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import path from 'node:path';

import {
  EXT_GUARDRAIL_EVENT_V1 as MODEL_EXT_GUARDRAIL_EVENT_V1,
  EXT_HITL_V1 as MODEL_EXT_HITL_V1,
  EXT_HOTL_OBSERVABILITY_V1 as MODEL_EXT_HOTL_OBSERVABILITY_V1,
} from '@schemas/index.js';

/**
 * The A2A specification version this pod implements end-to-end.
 * @public
 */
export const A2A_PROTOCOL_VERSION = '0.3.5' as const;

/**
 * Default path (relative to CWD) of the AgentCore CLI's deployed-state
 * snapshot. Matches the Python pod's `DEFAULT_DEPLOYED_STATE_PATH`.
 * @public
 */
export const DEFAULT_DEPLOYED_STATE_PATH = path.join('agentcore', '.cli', 'deployed-state.json');

/**
 * Default `target` selector inside the deployed-state JSON. The
 * AgentCore CLI tracks deployments per "target" (e.g. `default`, `dev`).
 * @public
 */
export const DEFAULT_AGENTCORE_TARGET = 'default' as const;

/**
 * Default AWS Bedrock AgentCore Registry name. Created idempotently on
 * the first publish.
 *
 * The `Ts` suffix keeps this registry distinct from the Python pod's
 * `VaOpAlphaRegistry`, so the two pods do not share record namespaces.
 * @public
 */
export const DEFAULT_REGISTRY_NAME = 'VaOpAlphaTsRegistry' as const;

/**
 * Default record name used when the publish script falls back to a
 * single pod-wide AgentCard. Per-agent publishing uses each agent's
 * own `AGENT_NAME` for the record name instead.
 * @public
 */
export const DEFAULT_RECORD_NAME = 'VaOpAlphaTs' as const;

/**
 * Hostnames that {@link validatePublishableA2aUrl} rejects without the
 * `allowLocalUrl` escape hatch.
 * @public
 */
export const LOCAL_HOSTNAMES: ReadonlySet<string> = Object.freeze(new Set<string>(['localhost', '127.0.0.1', '::1']));

/**
 * Vendor extension URIs advertised on the AgentCard's
 * `capabilities.extensions[]`. Re-exported from the canonical
 * `@schemas/a2aModels/extensions` module so runtime + policy +
 * registry publisher all reference one source of truth.
 *
 * Kept as `export const` aliases so existing imports
 * (`import { EXT_HITL_V1 } from '@operations/agentcoreRegistry.js'`)
 * keep working without churn.
 * @public
 */
export const EXT_HITL_V1 = MODEL_EXT_HITL_V1;
/** @public */
export const EXT_HOTL_OBSERVABILITY_V1 = MODEL_EXT_HOTL_OBSERVABILITY_V1;
/** @public */
export const EXT_GUARDRAIL_EVENT_V1 = MODEL_EXT_GUARDRAIL_EVENT_V1;

/**
 * Pod-level platform skills aggregated into every AgentCard alongside
 * per-agent skills (matches Python `_POD_SKILLS`).
 * @public
 */
export const POD_PLATFORM_SKILLS: readonly string[] = Object.freeze([
  'contract_loading',
  'configuration_validation',
  'runtime_health',
  'agent_card_generation',
]);

/**
 * AgentCore resource IDs captured by the AgentCore CLI's
 * `deployed-state.json`.
 * @public
 */
export interface AgentCoreDeployedResources {
  readonly runtimeId: string;
  readonly runtimeArn: string;
  readonly memoryId: string;
  readonly memoryArn: string;
  readonly gatewayId: string;
  readonly gatewayArn: string;
  readonly gatewayUrl: string;
  readonly stackName: string;
}

/**
 * Renders an {@link AgentCoreDeployedResources} bundle into the
 * `x-va-op-alpha.agentcore` metadata block carried on the publishable
 * AgentCard.
 * @param resources - Deployed resource identifiers.
 * @returns String-keyed metadata, suitable for direct JSON inclusion.
 * @public
 */
export function buildAgentCardMetadata(resources: AgentCoreDeployedResources): Readonly<Record<string, string>> {
  return Object.freeze({
    runtimeId: resources.runtimeId,
    runtimeArn: resources.runtimeArn,
    memoryId: resources.memoryId,
    memoryArn: resources.memoryArn,
    gatewayId: resources.gatewayId,
    gatewayArn: resources.gatewayArn,
    gatewayUrl: resources.gatewayUrl,
    stackName: resources.stackName,
  });
}

/**
 * Options accepted by {@link loadDeployedResources}.
 * @public
 */
export interface LoadDeployedResourcesOptions {
  readonly target?: string;
}

/**
 * Loads runtime / memory / gateway / stack identifiers from the
 * AgentCore CLI's `deployed-state.json`. Throws when the file is
 * missing, malformed, or the requested target is absent.
 * @param filePath - Path to the deployed-state JSON. Defaults to
 *   {@link DEFAULT_DEPLOYED_STATE_PATH} (relative to CWD).
 * @param options - Override the AgentCore target (defaults to
 *   {@link DEFAULT_AGENTCORE_TARGET}).
 * @returns The deployed resources bundle.
 * @public
 */
export async function loadDeployedResources(
  filePath: string = DEFAULT_DEPLOYED_STATE_PATH,
  options: LoadDeployedResourcesOptions = {},
): Promise<AgentCoreDeployedResources> {
  const target = options.target ?? DEFAULT_AGENTCORE_TARGET;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Caller-supplied path is the documented surface for this helper.
  const raw = await readFile(filePath, { encoding: 'utf8' });
  const parsed: unknown = JSON.parse(raw);
  const state = parsed as {
    readonly targets?: Readonly<Record<string, unknown>>;
  };
  const targets = state.targets;
  if (targets === undefined || typeof targets !== 'object') {
    throw new Error(`deployed-state.json is missing 'targets': ${filePath}`);
  }
  // eslint-disable-next-line security/detect-object-injection -- target key originates from caller-supplied option, validated to be a string.
  const targetEntry = targets[target];
  if (targetEntry === undefined || typeof targetEntry !== 'object') {
    throw new Error(`deployed-state.json target '${target}' not found in ${filePath}`);
  }
  const resources = (targetEntry as { readonly resources?: unknown }).resources;
  if (resources === undefined || typeof resources !== 'object') {
    throw new Error(`deployed-state.json target '${target}' has no 'resources'`);
  }
  const block = resources as {
    readonly runtimes?: Readonly<Record<string, unknown>>;
    readonly memories?: Readonly<Record<string, unknown>>;
    readonly mcp?: { readonly gateways?: Readonly<Record<string, unknown>> };
    readonly stackName?: unknown;
  };
  const runtime = block.runtimes?.['VaOpAlpha'] as
    | { readonly runtimeId?: unknown; readonly runtimeArn?: unknown }
    | undefined;
  const memory = block.memories?.['VaOpAlphaMemory'] as
    | { readonly memoryId?: unknown; readonly memoryArn?: unknown }
    | undefined;
  const gateway = block.mcp?.gateways?.['VaOpAlphaGateway'] as
    | { readonly gatewayId?: unknown; readonly gatewayArn?: unknown; readonly gatewayUrl?: unknown }
    | undefined;
  const stackName = block.stackName;

  if (
    runtime === undefined ||
    typeof runtime.runtimeId !== 'string' ||
    typeof runtime.runtimeArn !== 'string' ||
    memory === undefined ||
    typeof memory.memoryId !== 'string' ||
    typeof memory.memoryArn !== 'string' ||
    gateway === undefined ||
    typeof gateway.gatewayId !== 'string' ||
    typeof gateway.gatewayArn !== 'string' ||
    typeof gateway.gatewayUrl !== 'string' ||
    typeof stackName !== 'string'
  ) {
    throw new Error(`deployed-state.json target '${target}' is missing required runtime/memory/gateway fields`);
  }

  return Object.freeze({
    runtimeId: runtime.runtimeId,
    runtimeArn: runtime.runtimeArn,
    memoryId: memory.memoryId,
    memoryArn: memory.memoryArn,
    gatewayId: gateway.gatewayId,
    gatewayArn: gateway.gatewayArn,
    gatewayUrl: gateway.gatewayUrl,
    stackName,
  });
}

/**
 * Single skill descriptor on the AgentCard. Matches the A2A spec's
 * `AgentSkill` shape (id, name, description, tags, inputModes,
 * outputModes, examples).
 * @public
 */
export interface PublishableAgentCardSkill {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly inputModes: readonly string[];
  readonly outputModes: readonly string[];
  readonly examples: readonly string[];
}

/**
 * The shape of the AgentCard JSON we publish to the AgentCore Registry.
 *
 * Spec-faithful A2A v0.3.x with the pod's vendor `x-va-op-alpha`
 * extension block. The structure round-trips through `JSON.stringify`
 * unchanged — no `undefined` values land in the published payload
 * because we build the object incrementally and omit missing optional
 * fields.
 * @public
 */
export interface PublishableAgentCard {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly version: string;
  readonly protocolVersion: string;
  readonly capabilities: {
    readonly streaming: boolean;
    readonly pushNotifications: boolean;
    readonly stateTransitionHistory: boolean;
    readonly extensions: readonly {
      readonly id: string;
      readonly uri: string;
      readonly description: string;
    }[];
  };
  readonly defaultInputModes: readonly string[];
  readonly defaultOutputModes: readonly string[];
  readonly skills: readonly PublishableAgentCardSkill[];
  readonly securitySchemes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly security: readonly Readonly<Record<string, readonly string[]>>[];
  readonly provider: {
    readonly name: string;
    readonly url: string;
    readonly supportEmail: string;
  };
  readonly documentationUrl: string;
  readonly preferredTransport: string;
  readonly additionalInterfaces: readonly Readonly<Record<string, string>>[];
  readonly supportsAuthenticatedExtendedCard: boolean;
  readonly 'x-va-op-alpha': {
    readonly package: string;
    readonly readiness_tier: string;
    readonly protocols: readonly string[];
    readonly contract_files: readonly string[];
    readonly a2a_methods: readonly string[];
    readonly a2a_methods_canonical: readonly string[];
    readonly agentcore?: Readonly<Record<string, string>>;
  };
}

/**
 * Options accepted by {@link buildPublishableAgentCard}.
 * @public
 */
export interface BuildPublishableAgentCardOptions {
  /**
   * Public HTTPS URL where this pod's A2A endpoint is reachable. The
   * value is validated against {@link validatePublishableA2aUrl}; pass
   * `allowLocalUrl: true` only for local fixtures / unit tests.
   */
  readonly a2aUrl: string;
  /**
   * Deployed AgentCore resources (ARNs, IDs, gateway URL). Surfaced
   * under `x-va-op-alpha.agentcore` on the published card so callers
   * can correlate the AgentCard with its backing AWS resources.
   */
  readonly deployedResources: AgentCoreDeployedResources;
  /**
   * Permit `http://`, `localhost`, `*.local`, and private/loopback IP
   * addresses. Defaults to `false` (production posture).
   */
  readonly allowLocalUrl?: boolean;
  /**
   * Pod identity (matches the top-level `name` field of the AgentCard).
   * Defaults to `va-op-alpha-ts`.
   */
  readonly podName?: string;
  /**
   * Pod semver (matches the `version` field of the AgentCard). Defaults
   * to `0.1.0`.
   */
  readonly podVersion?: string;
  /**
   * Per-agent skill labels aggregated into the AgentCard. The platform
   * skills in {@link POD_PLATFORM_SKILLS} are always prepended.
   */
  readonly agentSkills?: readonly string[];
  /**
   * Names of contract files surfaced under `x-va-op-alpha.contract_files`.
   * Defaults to the canonical eight vertical contracts.
   */
  readonly contractFiles?: readonly string[];
  /**
   * A2A method names surfaced under `x-va-op-alpha.a2a_methods`.
   * Defaults to an empty list.
   */
  readonly a2aMethods?: readonly string[];
  /**
   * Canonical A2A method names surfaced under
   * `x-va-op-alpha.a2a_methods_canonical`. Defaults to the well-known
   * `message/*`, `tasks/*` namespace.
   */
  readonly canonicalA2aMethods?: readonly string[];
}

const DEFAULT_POD_NAME = 'va-op-alpha-ts' as const;
const DEFAULT_POD_VERSION = '0.1.0' as const;
const DEFAULT_POD_DESCRIPTION = 'Vertical Agent starter-kit contract and runtime surface.' as const;
const DEFAULT_DOCUMENTATION_URL = 'https://va-op-alpha.example.com/docs' as const;
const DEFAULT_PROVIDER_URL = 'https://va-op-alpha.example.com' as const;
const DEFAULT_PROVIDER_NAME = 'Vertical Agent Starter-Kit' as const;
const DEFAULT_PROVIDER_SUPPORT_EMAIL = 'team@va-op-alpha.example.com' as const;
const DEFAULT_PREFERRED_TRANSPORT = 'http+json' as const;
const DEFAULT_CONTRACT_FILES: readonly string[] = Object.freeze([
  'EVALUATION.md',
  'MANNERS.md',
  'MEMORY.md',
  'ORCHESTRATION.md',
  'README.md',
  'ROUTER.md',
  'SKILLS.md',
  'SOUL.md',
  'TOOLS.md',
]);
const DEFAULT_CANONICAL_A2A_METHODS: readonly string[] = Object.freeze([
  'message/send',
  'message/stream',
  'tasks/cancel',
  'tasks/get',
  'tasks/pushNotificationConfig/delete',
  'tasks/pushNotificationConfig/get',
  'tasks/pushNotificationConfig/list',
  'tasks/pushNotificationConfig/set',
  'tasks/resubscribe',
]);

/**
 * Builds the spec-faithful A2A v0.3.x AgentCard JSON published to the
 * AgentCore Registry.
 * @param options - Build options.
 * @returns Frozen, JSON-serialisable AgentCard.
 * @throws Error when `a2aUrl` is rejected by {@link validatePublishableA2aUrl}.
 * @public
 */
export function buildPublishableAgentCard(options: BuildPublishableAgentCardOptions): PublishableAgentCard {
  validatePublishableA2aUrl(options.a2aUrl, { allowLocalUrl: options.allowLocalUrl ?? false });

  const podName = options.podName ?? DEFAULT_POD_NAME;
  const podVersion = options.podVersion ?? DEFAULT_POD_VERSION;
  const agentSkills = options.agentSkills ?? [];
  const contractFiles = [...(options.contractFiles ?? DEFAULT_CONTRACT_FILES)].toSorted();
  const a2aMethods = [...(options.a2aMethods ?? [])].toSorted();
  const canonicalA2aMethods = [...(options.canonicalA2aMethods ?? DEFAULT_CANONICAL_A2A_METHODS)].toSorted();
  const agentcore = buildAgentCardMetadata(options.deployedResources);

  return Object.freeze({
    name: podName,
    description: DEFAULT_POD_DESCRIPTION,
    url: options.a2aUrl,
    version: podVersion,
    protocolVersion: A2A_PROTOCOL_VERSION,
    capabilities: Object.freeze({
      streaming: true,
      pushNotifications: true,
      stateTransitionHistory: true,
      extensions: Object.freeze([
        Object.freeze({
          id: 'hitl-v1',
          uri: EXT_HITL_V1,
          description: 'Durable HITL pause/resume contract with approval receipts.',
        }),
        Object.freeze({
          id: 'hotl-observability-v1',
          uri: EXT_HOTL_OBSERVABILITY_V1,
          description: 'Streaming observability metadata (cost, tokens, risk, OTel propagation).',
        }),
        Object.freeze({
          id: 'guardrail-event-v1',
          uri: EXT_GUARDRAIL_EVENT_V1,
          description: 'Structured guardrail/risk events; supports DataPart, status, and AOS patterns.',
        }),
      ]),
    }),
    defaultInputModes: Object.freeze(['text/plain', 'application/json']),
    defaultOutputModes: Object.freeze(['text/plain', 'application/json']),
    skills: Object.freeze(buildSkills(agentSkills)),
    securitySchemes: Object.freeze({
      bearerAuth: Object.freeze({
        type: 'http',
        scheme: 'bearer',
        description: 'Bearer token with tenant-scoped authorization.',
      }),
    }),
    security: Object.freeze([Object.freeze({ bearerAuth: Object.freeze(['task:delegate']) })]),
    provider: Object.freeze({
      name: DEFAULT_PROVIDER_NAME,
      url: DEFAULT_PROVIDER_URL,
      supportEmail: DEFAULT_PROVIDER_SUPPORT_EMAIL,
    }),
    documentationUrl: DEFAULT_DOCUMENTATION_URL,
    preferredTransport: DEFAULT_PREFERRED_TRANSPORT,
    additionalInterfaces: Object.freeze([]),
    supportsAuthenticatedExtendedCard: false,
    'x-va-op-alpha': Object.freeze({
      package: 'va_op_alpha_ts',
      readiness_tier: 'foundation-only',
      protocols: Object.freeze(['a2a', 'mcp', 'rest']),
      contract_files: Object.freeze(contractFiles),
      a2a_methods: Object.freeze(a2aMethods),
      a2a_methods_canonical: Object.freeze(canonicalA2aMethods),
      agentcore,
    }),
  });
}

function buildSkills(agentSkills: readonly string[]): PublishableAgentCardSkill[] {
  const merged = [...POD_PLATFORM_SKILLS, ...agentSkills];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const label of merged) {
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(label);
    }
  }
  return unique.map((label) => ({
    id: label.toLowerCase().replaceAll(' ', '_'),
    name: titleCaseSkill(label),
    description: `Starter-kit capability: ${label}.`,
    tags: Object.freeze(['starter-kit']),
    inputModes: Object.freeze(['text/plain', 'application/json']),
    outputModes: Object.freeze(['text/plain', 'application/json']),
    examples: Object.freeze([]),
  }));
}

function titleCaseSkill(label: string): string {
  return label
    .replaceAll('_', ' ')
    .split(' ')
    .map((token) => {
      const head = token.charAt(0);
      return head.length === 0 ? token : head.toUpperCase() + token.slice(1);
    })
    .join(' ');
}

/**
 * Identity of one agent registered in the pod, as needed to build its
 * own A2A AgentCard.
 *
 * Structurally compatible with each entry of
 * `createAgentRegistry().agents` (from `@/agents`). Callers either pass
 * registry entries directly or assemble equivalents in tests.
 * @public
 */
export interface PublishableAgentIdentity {
  /** Snake-case agent name (matches the package folder, e.g. `hello_agent`). */
  readonly name: string;
  /** SemVer string of the agent's contract surface. */
  readonly version: string;
  /** Stable identifier of the primary skill (e.g. `hello-greet`). */
  readonly skillId: string;
  /** Human-readable skill name (e.g. `Hello Greeter`). */
  readonly skillName: string;
  /** What the skill does (one-line summary). */
  readonly skillDescription: string;
  /**
   * A2A JSON-RPC method names this agent dispatches (`hello/say`,
   * `hello/status`, …). Surfaced under `x-va-op-alpha.a2a_methods` so
   * registry consumers can pick the right method to call.
   */
  readonly a2aMethods: readonly string[];
}

/**
 * The strict subset of the A2A v0.3 AgentCard accepted by the AWS
 * Bedrock AgentCore Registry's A2A descriptor schema.
 *
 * AWS validates inlined `agentCard.inlineContent` against a lean
 * variant of the A2A spec: it does **not** accept `securitySchemes`,
 * `security`, `documentationUrl`, `preferredTransport`,
 * `additionalInterfaces`, `supportsAuthenticatedExtendedCard`,
 * `capabilities.stateTransitionHistory`, `capabilities.extensions`,
 * extra fields on `skills[]` (`inputModes` / `outputModes` /
 * `examples`), or vendor extensions like `x-va-op-alpha`. The card
 * must also use `provider.organization` (not `name`) and ship
 * `supportedInterfaces[]` + `taskUrl` so callers know which transport
 * to use.
 *
 * Use {@link buildAgentCardForAgent} to construct this shape.
 * @public
 */
export interface RegistryPublishableAgentCard {
  readonly name: string;
  readonly description: string;
  readonly version: string;
  readonly protocolVersion: string;
  readonly url: string;
  readonly taskUrl: string;
  readonly provider: {
    readonly organization: string;
    readonly url: string;
  };
  readonly capabilities: {
    readonly streaming: boolean;
    readonly pushNotifications: boolean;
  };
  readonly defaultInputModes: readonly string[];
  readonly defaultOutputModes: readonly string[];
  readonly skills: readonly {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly tags: readonly string[];
  }[];
  readonly supportedInterfaces: readonly {
    readonly protocolBinding: string;
    readonly url: string;
  }[];
}

/**
 * Options accepted by {@link buildAgentCardForAgent}.
 * @public
 */
export interface BuildAgentCardForAgentOptions {
  readonly a2aUrl: string;
  readonly deployedResources: AgentCoreDeployedResources;
  readonly allowLocalUrl?: boolean;
  readonly agent: PublishableAgentIdentity;
}

/**
 * Builds one strict A2A v0.3 AgentCard per agent, suitable for the
 * AWS Bedrock AgentCore Registry. See
 * {@link RegistryPublishableAgentCard} for what fields AWS accepts.
 *
 * Each card carries:
 *
 * - `name` / `version` = the agent's identity (so registry callers can
 *   discover `hello_agent` distinctly from `echo_agent`).
 * - `skills[0]` = the agent's own primary skill (id / name /
 *   description / tags).
 * - `url` / `taskUrl` = the pod-wide A2A endpoint (all agents share it;
 *   dispatch is by JSON-RPC method name inside the pod).
 * - `supportedInterfaces[]` = transport binding (`JSONRPC` + the same
 *   URL) so registry consumers know how to call the agent.
 *
 * The `deployedResources` / `agent.a2aMethods` are not surfaced on
 * the registry card because AWS rejects vendor extension blocks; they
 * remain available on the pod-wide spec-faithful card built by
 * {@link buildPublishableAgentCard}.
 * @param options - Build options.
 * @returns Frozen, JSON-serialisable strict AgentCard scoped to one agent.
 * @throws Error when `a2aUrl` is rejected by {@link validatePublishableA2aUrl}.
 * @public
 */
export function buildAgentCardForAgent(options: BuildAgentCardForAgentOptions): RegistryPublishableAgentCard {
  validatePublishableA2aUrl(options.a2aUrl, { allowLocalUrl: options.allowLocalUrl ?? false });

  const agent = options.agent;
  void options.deployedResources;

  return Object.freeze({
    name: agent.name,
    description: agent.skillDescription,
    version: agent.version,
    protocolVersion: A2A_PROTOCOL_VERSION,
    url: options.a2aUrl,
    taskUrl: options.a2aUrl,
    provider: Object.freeze({
      organization: DEFAULT_PROVIDER_NAME,
      url: DEFAULT_PROVIDER_URL,
    }),
    capabilities: Object.freeze({
      streaming: true,
      pushNotifications: true,
    }),
    defaultInputModes: Object.freeze(['text/plain', 'application/json']),
    defaultOutputModes: Object.freeze(['text/plain', 'application/json']),
    skills: Object.freeze([
      Object.freeze({
        id: agent.skillId,
        name: agent.skillName,
        description: agent.skillDescription,
        tags: Object.freeze(['va-op-alpha-ts', 'agent']),
      }),
    ]),
    supportedInterfaces: Object.freeze([
      Object.freeze({
        protocolBinding: 'JSONRPC',
        url: options.a2aUrl,
      }),
    ]),
  });
}

/**
 * One agent's publishable bundle: identity + AgentCard + ready-to-send
 * create-registry-record payload.
 * @public
 */
export interface AgentRecordPayload {
  readonly agent: PublishableAgentIdentity;
  readonly agentCard: RegistryPublishableAgentCard;
  readonly recordRequest: AgentCoreRegistryRecordRequest;
}

/**
 * Options accepted by {@link buildAgentRecordPayloads}.
 * @public
 */
export interface BuildAgentRecordPayloadsOptions {
  readonly a2aUrl: string;
  readonly deployedResources: AgentCoreDeployedResources;
  readonly allowLocalUrl?: boolean;
  readonly agents: readonly PublishableAgentIdentity[];
}

/**
 * Produces one publishable bundle per agent, ready to feed into the
 * publish script's loop. The bundle's `recordRequest.name` is the
 * agent's snake_case name so the registry listing shows
 * `hello_agent`, `echo_agent`, `infra_validate` rather than one opaque
 * pod-wide entry.
 * @param options - Build options.
 * @returns Frozen array of agent record payloads.
 * @public
 */
export function buildAgentRecordPayloads(options: BuildAgentRecordPayloadsOptions): readonly AgentRecordPayload[] {
  return Object.freeze(
    options.agents.map((agent) => {
      const agentCard = buildAgentCardForAgent({
        a2aUrl: options.a2aUrl,
        deployedResources: options.deployedResources,
        allowLocalUrl: options.allowLocalUrl ?? false,
        agent,
      });
      const recordRequest = buildRegistryRecordRequest({
        agentCard,
        recordName: agent.name,
        recordVersion: agent.version,
      });
      return Object.freeze({ agent, agentCard, recordRequest });
    }),
  );
}

/**
 * Builds the canonical AWS Bedrock AgentCore Runtime invocation URL
 * a caller hits to invoke the orchestrator (and through it any agent
 * dispatched by JSON-RPC method name inside the pod). The shape
 * matches what the AWS SDK signs internally and what the Python pod
 * publishes (`https://bedrock-agentcore.<region>.amazonaws.com/runtimes/<runtimeId>/invocations?accountId=<accountId>`).
 * Parses `arn:aws:bedrock-agentcore:<region>:<accountId>:runtime/<runtimeId>`.
 * @param runtimeArn - AgentCore Runtime ARN.
 * @returns Canonical invocation URL.
 * @throws Error when the ARN is not a recognised AgentCore Runtime ARN.
 * @public
 */
export function deriveAgentCoreInvocationUrl(runtimeArn: string): string {
  const match = /^arn:aws:bedrock-agentcore:([^:]+):(\d+):runtime\/(.+)$/.exec(runtimeArn);
  if (match === null) {
    throw new Error(`Cannot derive invocation URL: '${runtimeArn}' is not an AgentCore Runtime ARN.`);
  }
  const region = match[1] ?? '';
  const accountId = match[2] ?? '';
  const runtimeId = match[3] ?? '';
  return `https://bedrock-agentcore.${region}.amazonaws.com/runtimes/${runtimeId}/invocations?accountId=${accountId}`;
}

/**
 * AWS Bedrock AgentCore Registry's `schemaVersion` for A2A descriptors.
 *
 * AWS rejects full semver strings here (e.g. `"0.3.5"`); it accepts
 * only the major.minor schema family (`"0.2"`, `"0.3"`). The full
 * A2A protocol version of the card stays inside the inlined content
 * under `protocolVersion`.
 * @public
 */
export const A2A_REGISTRY_SCHEMA_VERSION = '0.3' as const;

/**
 * Shape of the `create-registry-record` CLI input for an A2A AgentCard
 * record. Matches the Python pod's `AgentCoreRegistryRecordRequest`.
 * @public
 */
export interface AgentCoreRegistryRecordRequest {
  readonly name: string;
  readonly description: string;
  readonly descriptorType: 'A2A';
  readonly descriptors: {
    readonly a2a: {
      readonly agentCard: {
        readonly schemaVersion: string;
        readonly inlineContent: string;
      };
    };
  };
  readonly recordVersion: string;
  readonly agentCardSha256: string;
}

/**
 * Options accepted by {@link buildRegistryRecordRequest}.
 * @public
 */
export interface BuildRegistryRecordRequestOptions {
  /**
   * AgentCard to publish. Accepts either the strict registry shape
   * ({@link RegistryPublishableAgentCard}) or the pod-wide
   * spec-faithful card ({@link PublishableAgentCard}); the
   * `create-registry-record` payload only depends on JSON-serialisable
   * `name`, `version`, and `protocolVersion` fields.
   */
  readonly agentCard: PublishableAgentCard | RegistryPublishableAgentCard;
  readonly recordName?: string;
  readonly recordVersion?: string;
}

/**
 * Builds the create-registry-record payload for the given AgentCard.
 *
 * The `inlineContent` is a canonical, key-sorted JSON serialisation
 * of `agentCard` so the resulting SHA-256 is stable across publishes
 * and matches the Python pod's `canonical_json` output bit-for-bit.
 * @param options - Build options.
 * @returns Frozen create-registry-record payload + SHA-256.
 * @public
 */
export function buildRegistryRecordRequest(options: BuildRegistryRecordRequestOptions): AgentCoreRegistryRecordRequest {
  const inlineContent = canonicalJson(options.agentCard);
  const version = options.recordVersion ?? options.agentCard.version;
  return Object.freeze({
    name: options.recordName ?? DEFAULT_RECORD_NAME,
    description: 'va-op-alpha-ts A2A AgentCard',
    descriptorType: 'A2A',
    descriptors: Object.freeze({
      a2a: Object.freeze({
        agentCard: Object.freeze({
          schemaVersion: A2A_REGISTRY_SCHEMA_VERSION,
          inlineContent,
        }),
      }),
    }),
    recordVersion: version,
    agentCardSha256: sha256Text(inlineContent),
  });
}

/**
 * Renders an {@link AgentCoreRegistryRecordRequest} as the AWS CLI
 * `--cli-input-json` payload (adds the parent `registryId`).
 *
 * Stable across publishes — same arguments produce byte-identical JSON.
 * @param request - The registry record request.
 * @param registryId - Parent registry ID.
 * @returns CLI input object suitable for `JSON.stringify` /
 *   `--cli-input-json file://...`.
 * @public
 */
export function asCliInput(
  request: AgentCoreRegistryRecordRequest,
  registryId: string,
): Readonly<Record<string, unknown>> {
  return Object.freeze({
    registryId,
    name: request.name,
    description: request.description,
    descriptorType: request.descriptorType,
    descriptors: request.descriptors,
    recordVersion: request.recordVersion,
  });
}

/**
 * Stable, minified JSON serialiser with recursively sorted keys.
 *
 * Mirrors Python's `json.dumps(value, sort_keys=True, separators=...)`
 * — two callers compare SHA-256 of the resulting string, so
 * byte-stability matters.
 * @param value - Any JSON-compatible value.
 * @returns Canonical JSON string.
 * @public
 */
export function canonicalJson(value: unknown): string {
  return canonicalStringify(value);
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entryValue]) => entryValue !== undefined)
      .toSorted(([leftKey], [rightKey]) => (leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0));
    return `{${entries
      .map(([key, entryValue]) => `${JSON.stringify(key)}:${canonicalStringify(entryValue)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Returns the SHA-256 hex digest of the given text payload.
 * @param value - Text payload to hash.
 * @returns Hex-encoded SHA-256 digest.
 * @public
 */
export function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Options accepted by {@link validatePublishableA2aUrl}.
 * @public
 */
export interface ValidatePublishableA2aUrlOptions {
  readonly allowLocalUrl?: boolean;
}

/**
 * Rejects A2A URLs that are not safe to publish to a public registry.
 *
 * Default posture (production):
 * - MUST be `https`.
 * - MUST NOT resolve to `localhost`, `127.0.0.1`, `::1`, or `*.local`.
 * - MUST NOT resolve to RFC1918 / loopback / link-local IP literals.
 *
 * Pass `allowLocalUrl: true` only for fixtures / unit tests — the
 * AgentCore Registry will happily store any URL but downstream
 * discovery consumers reject local addresses.
 * @param url - The A2A URL advertised on the AgentCard.
 * @param options - Validation options.
 * @throws Error when the URL is rejected.
 * @public
 */
export function validatePublishableA2aUrl(url: string, options: ValidatePublishableA2aUrlOptions = {}): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('A2A URL must be an absolute http(s) URL.');
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.host.length === 0) {
    throw new Error('A2A URL must be an absolute http(s) URL.');
  }
  if (options.allowLocalUrl === true) {
    return;
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Registry publication requires an HTTPS A2A URL.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (LOCAL_HOSTNAMES.has(hostname) || hostname.endsWith('.local')) {
    throw new Error('Registry publication refuses localhost A2A URLs.');
  }
  const ipKind = isIP(hostname);
  if (ipKind === 0) {
    return;
  }
  if (isPrivateOrLocalIp(hostname, ipKind)) {
    throw new Error('Registry publication refuses private A2A URLs.');
  }
}

function isPrivateOrLocalIp(hostname: string, ipKind: number): boolean {
  if (ipKind === 4) {
    return isPrivateIPv4(hostname);
  }
  return isPrivateIPv6(hostname);
}

function isPrivateIPv4(hostname: string): boolean {
  const octets = hostname.split('.').map((part) => Number.parseInt(part, 10));
  if (octets.length !== 4 || octets.some((octet) => Number.isNaN(octet))) {
    return false;
  }
  const [first, second] = octets as [number, number, number, number];
  if (first === 10) return true;
  if (first === 127) return true;
  if (first === 169 && second === 254) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 168) return true;
  return false;
}

function isPrivateIPv6(hostname: string): boolean {
  const normalised = hostname.toLowerCase();
  if (normalised === '::1') return true;
  if (normalised === '::') return true;
  if (normalised.startsWith('fe80:') || normalised.startsWith('fe80::')) return true;
  if (normalised.startsWith('fc') || normalised.startsWith('fd')) return true;
  return false;
}

/**
 * Extracts and parses the inline A2A AgentCard from a `get-registry-record`
 * response.
 * @param record - AWS response payload.
 * @returns Parsed AgentCard JSON.
 * @throws Error when the record does not contain an inline A2A AgentCard.
 * @public
 */
export function extractInlineAgentCard(record: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const descriptors = (record['descriptors'] ?? {}) as Readonly<Record<string, unknown>>;
  const a2a = (descriptors['a2a'] ?? {}) as Readonly<Record<string, unknown>>;
  const agentCard = (a2a['agentCard'] ?? {}) as Readonly<Record<string, unknown>>;
  const inline = agentCard['inlineContent'];
  if (typeof inline !== 'string') {
    throw new TypeError('Registry record does not contain inline A2A AgentCard content.');
  }
  return JSON.parse(inline) as Readonly<Record<string, unknown>>;
}

/**
 * Extracts a registry-record ID from common AWS response shapes.
 * @param record - AWS response payload.
 * @returns Record ID string.
 * @throws Error when no record ID is present.
 * @public
 */
export function extractRecordId(record: Readonly<Record<string, unknown>>): string {
  for (const key of ['recordId', 'registryRecordId', 'id'] as const) {
    // eslint-disable-next-line security/detect-object-injection -- Iterating a fixed allow-list of keys.
    const value = record[key];
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }
  const arn = record['recordArn'];
  if (typeof arn === 'string' && arn.length > 0) {
    const tail = arn.split('/').pop();
    if (tail !== undefined && tail.length > 0) {
      return tail;
    }
  }
  const nested = record['registryRecord'];
  if (nested !== undefined && typeof nested === 'object' && nested !== null) {
    return extractRecordId(nested as Readonly<Record<string, unknown>>);
  }
  throw new Error(`Unable to find registry record ID in AWS response: ${JSON.stringify(record)}`);
}

/**
 * Extracts a registry ID from common AWS response shapes.
 * @param registry - AWS response payload.
 * @returns Registry ID string.
 * @throws Error when no registry ID is present.
 * @public
 */
export function extractRegistryId(registry: Readonly<Record<string, unknown>>): string {
  for (const key of ['registryId', 'id'] as const) {
    // eslint-disable-next-line security/detect-object-injection -- Iterating a fixed allow-list of keys.
    const value = registry[key];
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }
  const arn = registry['registryArn'];
  if (typeof arn === 'string' && arn.length > 0) {
    const tail = arn.split('/').pop();
    if (tail !== undefined && tail.length > 0) {
      return tail;
    }
  }
  const nested = registry['registry'];
  if (nested !== undefined && typeof nested === 'object' && nested !== null) {
    return extractRegistryId(nested as Readonly<Record<string, unknown>>);
  }
  throw new Error(`Unable to find registry ID in AWS response: ${JSON.stringify(registry)}`);
}

/**
 * Returns the first AWS list item whose `name` field matches the
 * requested value, or `undefined` if none match.
 * @param items - AWS list response items.
 * @param name - Name to search for.
 * @returns The matching item, if any.
 * @public
 */
export function findNamedItem(
  items: readonly Readonly<Record<string, unknown>>[],
  name: string,
): Readonly<Record<string, unknown>> | undefined {
  return items.find((item) => item['name'] === name);
}
