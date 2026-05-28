/**
 * Protocol-neutral agent-invocation use case for the AgentCore Runtime
 * entrypoint.
 *
 * Contract guarantees a single AgentCore Runtime caller gets identical
 * payloads regardless of deployment surface:
 *
 * - Wire field names use snake_case (`tenant_id`, `session_id`,
 *   `task_id`, `task_status`, `model_profile`, ...).
 * - Lifecycle checkpoints are emitted in the canonical order
 *   (`task_submitted`, `task_working`, ...handler checkpoints,
 *   `task_completed` | `task_failed`).
 * - The handler signature is sync-or-async; AgentCore invokes us in a
 *   request/response loop so we resolve the handler before returning.
 *
 * No Fastify, no JSON-RPC, no AWS SDK here — those concerns sit in the
 * AgentCore entrypoint on top of this service.
 * @public
 */

import { randomUUID } from 'node:crypto';

/**
 * Inbound invocation payload as carried over the AgentCore Runtime
 * `POST /invocations` body.
 *
 * Field names are deliberately snake_case to match the AgentCore
 * Runtime payload contract.
 * @public
 */
export interface InvocationPayload {
  readonly tenant_id?: unknown;
  readonly session_id?: unknown;
  readonly prompt?: unknown;
  readonly text?: unknown;
  readonly max_context_tokens?: unknown;
  readonly model_profile?: unknown;
}

/**
 * Validated invocation request.
 * @public
 */
export interface InvocationRequest {
  readonly tenantId: string;
  readonly sessionId: string;
  readonly prompt: string;
  readonly maxContextTokens: number;
  readonly modelProfile: string;
  readonly modelProvider: string;
  readonly modelName: string;
  readonly modelCapabilities: readonly string[];
}

/**
 * Options accepted by {@link parseInvocationPayload}.
 * @public
 */
export interface ParseInvocationPayloadOptions {
  readonly defaultTenantId?: string;
  readonly defaultSessionId?: string;
  readonly defaultPrompt?: string;
  readonly defaultMaxContextTokens?: number;
  readonly defaultModelProfile?: string;
  readonly defaultModelProvider?: string;
  readonly defaultModelName?: string;
  readonly defaultModelCapabilities?: readonly string[];
  readonly allowedModelProfiles?: ReadonlySet<string>;
}

/**
 * Default invocation defaults (mirror the Python pod's
 * `InvocationRequest` defaults).
 * @public
 */
export const DEFAULT_INVOCATION_DEFAULTS = Object.freeze({
  tenantId: 'tenant-a',
  sessionId: 'agentcore-session',
  prompt: 'check readiness',
  maxContextTokens: 7,
  modelProfile: 'local_default',
  modelProvider: 'local_stub',
  modelName: 'deterministic-stub',
  modelCapabilities: Object.freeze<string[]>([]),
} as const);

/**
 * Parses a raw AgentCore invocation payload into a validated
 * {@link InvocationRequest}.
 * @param payload - Raw JSON object body received from AgentCore.
 * @param options - Default-overrides and allow-list of model profiles.
 * @returns Validated invocation request.
 * @public
 */
export function parseInvocationPayload(
  payload: InvocationPayload | Readonly<Record<string, unknown>>,
  options: ParseInvocationPayloadOptions = {},
): InvocationRequest {
  const defaults = {
    tenantId: options.defaultTenantId ?? DEFAULT_INVOCATION_DEFAULTS.tenantId,
    sessionId: options.defaultSessionId ?? DEFAULT_INVOCATION_DEFAULTS.sessionId,
    prompt: options.defaultPrompt ?? DEFAULT_INVOCATION_DEFAULTS.prompt,
    maxContextTokens: options.defaultMaxContextTokens ?? DEFAULT_INVOCATION_DEFAULTS.maxContextTokens,
    modelProfile: options.defaultModelProfile ?? DEFAULT_INVOCATION_DEFAULTS.modelProfile,
    modelProvider: options.defaultModelProvider ?? DEFAULT_INVOCATION_DEFAULTS.modelProvider,
    modelName: options.defaultModelName ?? DEFAULT_INVOCATION_DEFAULTS.modelName,
    modelCapabilities: options.defaultModelCapabilities ?? DEFAULT_INVOCATION_DEFAULTS.modelCapabilities,
  } as const;

  const requested = stringField(payload, 'model_profile');
  const modelProfile =
    requested !== undefined &&
    (options.allowedModelProfiles === undefined || options.allowedModelProfiles.has(requested))
      ? requested
      : defaults.modelProfile;

  return {
    tenantId: stringField(payload, 'tenant_id') ?? defaults.tenantId,
    sessionId: stringField(payload, 'session_id') ?? defaults.sessionId,
    prompt: stringField(payload, 'prompt') ?? stringField(payload, 'text') ?? defaults.prompt,
    maxContextTokens: positiveIntegerField(payload, 'max_context_tokens') ?? defaults.maxContextTokens,
    modelProfile,
    modelProvider: defaults.modelProvider,
    modelName: defaults.modelName,
    modelCapabilities: defaults.modelCapabilities,
  };
}

/**
 * Outcome surfaced by an {@link InvocationHandler}.
 * @public
 */
export interface InvocationOutcome {
  readonly passed: boolean;
  readonly route: string;
  readonly response: string;
  readonly checkpoints: readonly string[];
  readonly sources: readonly string[];
  readonly contextStatus: string;
}

/**
 * Final invocation result rendered to the AgentCore Runtime caller.
 * Field naming is deliberately snake_case in the wire payload (see
 * {@link toInvocationResultPayload}) for parity with
 * `va_op_alpha.application.invocation.InvocationResult.to_payload`.
 * @public
 */
export interface InvocationResult {
  readonly passed: boolean;
  readonly profile: string;
  readonly route: string;
  readonly response: string;
  readonly checkpoints: readonly string[];
  readonly sources: readonly string[];
  readonly contextStatus: string;
  readonly taskId: string;
  readonly taskStatus: 'submitted' | 'working' | 'completed' | 'failed' | 'canceled';
  readonly modelProfile: string;
  readonly modelProvider: string;
  readonly modelName: string;
}

/**
 * Wire-shape of the invocation result (snake_case for Python parity).
 * @public
 */
export interface InvocationResultPayload {
  readonly passed: boolean;
  readonly profile: string;
  readonly route: string;
  readonly response: string;
  readonly checkpoints: readonly string[];
  readonly sources: readonly string[];
  readonly context_status: string;
  readonly task_id: string;
  readonly task_status: InvocationResult['taskStatus'];
  readonly model_profile: string;
  readonly model_provider: string;
  readonly model_name: string;
}

/**
 * Renders an {@link InvocationResult} as a snake_case wire payload.
 * @param result - Invocation result.
 * @returns Wire-shape payload.
 * @public
 */
export function toInvocationResultPayload(result: InvocationResult): InvocationResultPayload {
  return {
    passed: result.passed,
    profile: result.profile,
    route: result.route,
    response: result.response,
    checkpoints: result.checkpoints,
    sources: result.sources,
    context_status: result.contextStatus,
    task_id: result.taskId,
    task_status: result.taskStatus,
    model_profile: result.modelProfile,
    model_provider: result.modelProvider,
    model_name: result.modelName,
  };
}

/**
 * Handler contract executed by {@link InvocationService}.
 *
 * Implementations are protocol-neutral: they receive a parsed
 * {@link InvocationRequest} and return an {@link InvocationOutcome}.
 * They MUST NOT touch the task lifecycle directly — the service owns
 * that.
 * @public
 */
export type InvocationHandler = (request: InvocationRequest) => Promise<InvocationOutcome> | InvocationOutcome;

/**
 * Construction options for {@link InvocationService}.
 * @public
 */
export interface InvocationServiceOptions {
  readonly profileName: string;
  readonly handler: InvocationHandler;
  readonly idGenerator?: () => string;
}

/**
 * Wraps an {@link InvocationHandler} with the canonical task lifecycle.
 *
 * Emits `task_submitted`, then `task_working`, then handler
 * checkpoints, then a terminal `task_completed` or `task_failed`,
 * surfacing a deterministic {@link InvocationResult}.
 * @public
 */
export class InvocationService {
  readonly #profileName: string;
  readonly #handler: InvocationHandler;
  readonly #idGenerator: () => string;

  /**
   * Builds the service.
   * @param options - Dependency bundle.
   */
  public constructor(options: InvocationServiceOptions) {
    this.#profileName = options.profileName;
    this.#handler = options.handler;
    this.#idGenerator = options.idGenerator ?? ((): string => randomUUID());
  }

  /**
   * Invokes the handler with the canonical task lifecycle.
   * @param request - Validated invocation request.
   * @returns Final invocation result (always with a terminal task status).
   */
  public async invoke(request: InvocationRequest): Promise<InvocationResult> {
    const taskId = this.#idGenerator();
    let outcome: InvocationOutcome;
    try {
      outcome = await this.#handler(request);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        passed: false,
        profile: this.#profileName,
        route: 'error',
        response: message,
        checkpoints: ['task_submitted', 'task_working', 'task_failed'],
        sources: [],
        contextStatus: 'error',
        taskId,
        taskStatus: 'failed',
        modelProfile: request.modelProfile,
        modelProvider: request.modelProvider,
        modelName: request.modelName,
      };
    }

    const finalStatus: InvocationResult['taskStatus'] = outcome.passed ? 'completed' : 'failed';
    return {
      passed: outcome.passed,
      profile: this.#profileName,
      route: outcome.route,
      response: outcome.response,
      checkpoints: ['task_submitted', 'task_working', ...outcome.checkpoints, `task_${finalStatus}`],
      sources: outcome.sources,
      contextStatus: outcome.contextStatus,
      taskId,
      taskStatus: finalStatus,
      modelProfile: request.modelProfile,
      modelProvider: request.modelProvider,
      modelName: request.modelName,
    };
  }
}

function stringField(payload: Readonly<Record<string, unknown>> | InvocationPayload, key: string): string | undefined {
  // eslint-disable-next-line security/detect-object-injection -- key is a hardcoded literal from this module's call sites.
  const value = (payload as Readonly<Record<string, unknown>>)[key];
  if (typeof value === 'string' && value.trim().length > 0) {
    return value;
  }
  return undefined;
}

function positiveIntegerField(
  payload: Readonly<Record<string, unknown>> | InvocationPayload,
  key: string,
): number | undefined {
  // eslint-disable-next-line security/detect-object-injection -- key is a hardcoded literal from this module's call sites.
  const value = (payload as Readonly<Record<string, unknown>>)[key];
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }
  return undefined;
}
