/**
 * Policy barrel — auth, guardrail chain, BlastRadiusCap (X-5),
 * structured guardrail events.
 * @public
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import type { AuditEntry, AuditSinkPort } from '@ports/index.js';

export { GuardrailEvent, GuardrailRecommendedAction, GuardrailSeverity } from './guardrails.js';
export type { GuardrailEventInit, GuardrailRecommendedActionValue, GuardrailSeverityValue } from './guardrails.js';

/**
 * Authorization action registry.
 *
 * Scopes are organised in three tiers (mirrors
 * `va_op_alpha.policy.auth.Action`):
 *
 * 1. **Task-level** (caller acts on their own task): `task:read`,
 *    `task:write`, `task:delete`, `task:delegate`, `tool:call`,
 *    `contracts:read`.
 * 2. **Agent supervision** (HOTL/HITL surface for human supervisors
 *    and other agents): `agent:read`, `agent:supervise`,
 *    `agent:cancel`, `agent:intervene`, `agent:supervise:guardrails`,
 *    `agent:audit`.
 * 3. **Domain-specific repo / memory / artifact / certification**:
 *    `repo:*`, `memory:*`, `artifact:*`, `certification:*`.
 *
 * The supervisor tier corresponds to the HOTL ladder documented in
 * the HOTL extension URI
 * `https://va-op-alpha.example.com/extensions/observability/v1`.
 * @public
 */
export const Action = {
  // Task-level
  TaskRead: 'task:read',
  TaskWrite: 'task:write',
  TaskDelete: 'task:delete',
  TaskDelegate: 'task:delegate',
  ToolCall: 'tool:call',
  ContractsRead: 'contracts:read',
  // Agent supervision (HOTL ladder)
  AgentRead: 'agent:read',
  AgentSupervise: 'agent:supervise',
  AgentCancel: 'agent:cancel',
  AgentIntervene: 'agent:intervene',
  AgentSuperviseGuardrails: 'agent:supervise:guardrails',
  AgentAudit: 'agent:audit',
  // Artifact
  ArtifactRead: 'artifact:read',
  ArtifactWrite: 'artifact:write',
  // Memory
  MemoryRead: 'memory:read',
  // Repo
  RepoRca: 'repo:rca',
  RepoPatch: 'repo:patch',
  RepoPrCreate: 'repo:pr:create',
  RepoPrApprove: 'repo:pr:approve',
  // Certification
  RunCertification: 'certification:run',
  ReadCertification: 'certification:read',
} as const;

/**
 * Authorization action.
 * @public
 */
export type Action = (typeof Action)[keyof typeof Action];

/**
 * Scopes a HOTL/HITL supervisor or supervising agent typically holds.
 *
 * Tooling can grant the whole bundle to a "head agent" while keeping
 * narrow per-action scopes for end-user calls. Mirrors
 * `va_op_alpha.policy.auth.SUPERVISOR_SCOPES` one-for-one.
 * @public
 */
export const SUPERVISOR_SCOPES: ReadonlySet<Action> = Object.freeze(
  new Set<Action>([
    Action.AgentRead,
    Action.AgentSupervise,
    Action.AgentCancel,
    Action.AgentIntervene,
    Action.AgentSuperviseGuardrails,
    Action.AgentAudit,
  ]),
);

/**
 * Authenticated principal.
 * @public
 */
export interface Principal {
  readonly id: string;
  readonly roles: readonly string[];
  readonly tenantId: string;
}

/**
 * Tenant-scoped resource reference.
 * @public
 */
// eslint-disable-next-line unicorn/prevent-abbreviations -- `ResourceRef` matches the policy spec terminology.
export interface ResourceRef {
  readonly id: string;
  readonly tenantId: string;
  readonly type: 'artifact' | 'task';
}

/**
 * Authorization context.
 * @public
 */
export interface AuthorizationContext {
  readonly action: Action;
  readonly principal: Principal;
  readonly resource: ResourceRef;
}

/**
 * Authorization decision.
 * @public
 */
export interface AuthorizationDecision {
  readonly action: Action;
  readonly allowed: boolean;
  readonly reason?: string;
}

/**
 * Guardrail in a layered chain.
 * @public
 */
export interface Guardrail {
  readonly evaluate: (context: AuthorizationContext) => Promise<AuthorizationDecision>;
  readonly name: string;
}

/**
 * Hash-chained audit record.
 * @public
 */
export interface AuditChainRecord {
  readonly entry: AuditEntry;
  readonly hash: string;
  readonly previousHash: string;
  readonly sequence: number;
}

/**
 * Guardrail chain options.
 * @public
 */
export interface LayeredGuardrailChainOptions {
  readonly auditSink?: AuditSinkPort;
}

/**
 * Approval token payload.
 * @public
 */
export interface ApprovalTokenPayload {
  readonly argumentsHash: string;
  readonly expiresAtEpochMs: number;
  readonly issuedAtEpochMs: number;
  readonly nonce: string;
  readonly tenantId: string;
  readonly toolName: string;
}

/**
 * HMAC-signed approval token.
 * @public
 */
export interface ApprovalToken extends ApprovalTokenPayload {
  readonly hmac: string;
}

/**
 * Approval token verification request.
 * @public
 */
export interface ApprovalTokenVerificationRequest {
  readonly argumentsHash: string;
  readonly tenantId: string;
  readonly token: ApprovalToken;
  readonly toolName: string;
}

/**
 * Approval nonce store.
 * @public
 */
export interface ApprovalNonceStore {
  readonly markUsed: (nonce: string, expiresAtEpochMs: number) => Promise<void>;
  readonly wasUsed: (nonce: string, nowEpochMs: number) => Promise<boolean>;
}

/**
 * Blast-radius cap type.
 * @public
 */
export type BlastRadiusCapType =
  | 'action_concurrency'
  | 'action_rpm'
  | 'cost_usd'
  | 'deny_list_path'
  | 'eval_tokens'
  | 'file_bytes'
  | 'modified_files'
  | 'tenant_rpm'
  | 'time_ms'
  | 'user_rpm';

/**
 * Blast-radius cap thresholds.
 * @public
 */
export interface BlastRadiusCaps {
  readonly actionConcurrency: number;
  readonly actionRpm: number;
  readonly costUsd: number;
  readonly denyListPaths: readonly string[];
  readonly evalTokens: number;
  readonly fileBytes: number;
  readonly modifiedFiles: number;
  readonly tenantRpm: number;
  readonly timeMs: number;
  readonly userRpm: number;
}

/**
 * Blast-radius usage sample.
 * @public
 */
export interface BlastRadiusUsage {
  readonly action: Action;
  readonly actionConcurrency: number;
  readonly actionRpm: number;
  readonly costUsd: number;
  readonly evalTokens: number;
  readonly fileBytes: number;
  readonly modifiedFiles: number;
  readonly paths: readonly string[];
  readonly tenantRpm: number;
  readonly timeMs: number;
  readonly userRpm: number;
}

/**
 * Approval-token validation error.
 * @public
 */
export class ApprovalTokenError extends Error {
  readonly reason: 'missing_hmac' | 'invalid_hmac' | 'replay' | 'expired' | 'scope_mismatch';

  /**
   * Creates an approval-token error.
   * @param reason - Failure reason.
   */
  public constructor(reason: ApprovalTokenError['reason']) {
    super(`approval token rejected: ${reason}`);
    this.name = 'ApprovalTokenError';
    this.reason = reason;
  }
}

/**
 * Evaluates blast-radius caps in deterministic order.
 * @param usage - Usage sample.
 * @param caps - Cap thresholds.
 * @returns Authorization-style decision.
 */
export function evaluateBlastRadiusCaps(usage: BlastRadiusUsage, caps: BlastRadiusCaps): AuthorizationDecision {
  const checks: readonly [BlastRadiusCapType, boolean][] = [
    ['cost_usd', usage.costUsd <= caps.costUsd],
    ['time_ms', usage.timeMs <= caps.timeMs],
    ['file_bytes', usage.fileBytes <= caps.fileBytes],
    ['action_concurrency', usage.actionConcurrency <= caps.actionConcurrency],
    ['action_rpm', usage.actionRpm <= caps.actionRpm],
    ['user_rpm', usage.userRpm <= caps.userRpm],
    ['tenant_rpm', usage.tenantRpm <= caps.tenantRpm],
    ['eval_tokens', usage.evalTokens <= caps.evalTokens],
    ['modified_files', usage.modifiedFiles <= caps.modifiedFiles],
    ['deny_list_path', !usage.paths.some((candidate) => caps.denyListPaths.includes(candidate))],
  ];

  const failed = checks.find(([, allowed]) => !allowed);

  if (failed !== undefined) {
    return {
      action: usage.action,
      allowed: false,
      reason: `blast_radius_${failed[0]}`,
    };
  }

  return { action: usage.action, allowed: true };
}

/**
 * In-memory replay-prevention nonce store.
 * @public
 */
export class InMemoryApprovalNonceStore implements ApprovalNonceStore {
  readonly #nonces = new Map<string, number>();

  /**
   * Marks a nonce used until the token expires.
   * @param nonce - Token nonce.
   * @param expiresAtEpochMs - Expiration time.
   * @returns Resolves when stored.
   */
  public markUsed(nonce: string, expiresAtEpochMs: number): Promise<void> {
    this.#nonces.set(nonce, expiresAtEpochMs);

    return Promise.resolve();
  }

  /**
   * Checks whether a nonce has already been used.
   * @param nonce - Token nonce.
   * @param nowEpochMs - Current epoch millis.
   * @returns Whether the nonce is still active and used.
   */
  public wasUsed(nonce: string, nowEpochMs: number): Promise<boolean> {
    const expiresAtEpochMs = this.#nonces.get(nonce);

    if (expiresAtEpochMs === undefined) {
      return Promise.resolve(false);
    }

    if (expiresAtEpochMs <= nowEpochMs) {
      this.#nonces.delete(nonce);

      return Promise.resolve(false);
    }

    return Promise.resolve(true);
  }
}

/**
 * HMAC approval-token issuer/verifier.
 * @public
 */
export class ApprovalTokenAuthority {
  readonly #nonceStore: ApprovalNonceStore;
  readonly #now: () => number;
  readonly #secret: string;

  /**
   * Creates an approval-token authority.
   * @param secret - Shared HMAC secret.
   * @param nonceStore - Replay-prevention store.
   * @param now - Clock source.
   */
  public constructor(secret: string, nonceStore = new InMemoryApprovalNonceStore(), now = Date.now) {
    this.#nonceStore = nonceStore;
    this.#now = now;
    this.#secret = secret;
  }

  /**
   * Issues a signed token payload.
   * @param payload - Approval token payload.
   * @returns Signed approval token.
   */
  public issue(payload: ApprovalTokenPayload): ApprovalToken {
    return {
      ...payload,
      hmac: signApprovalPayload(this.#secret, payload),
    };
  }

  /**
   * Verifies token scope, HMAC, expiry, and replay status.
   * @param request - Verification request.
   * @returns Resolves when valid.
   * @throws {@link ApprovalTokenError} When the token is invalid.
   */
  public async verify(request: ApprovalTokenVerificationRequest): Promise<void> {
    const now = this.#now();

    if (request.token.hmac.length === 0) {
      throw new ApprovalTokenError('missing_hmac');
    }

    if (
      request.token.tenantId !== request.tenantId ||
      request.token.toolName !== request.toolName ||
      request.token.argumentsHash !== request.argumentsHash
    ) {
      throw new ApprovalTokenError('scope_mismatch');
    }

    if (request.token.expiresAtEpochMs <= now) {
      throw new ApprovalTokenError('expired');
    }

    if (!timingSafeHexEqual(request.token.hmac, signApprovalPayload(this.#secret, request.token))) {
      throw new ApprovalTokenError('invalid_hmac');
    }

    if (await this.#nonceStore.wasUsed(request.token.nonce, now)) {
      throw new ApprovalTokenError('replay');
    }

    await this.#nonceStore.markUsed(request.token.nonce, request.token.expiresAtEpochMs);
  }
}

/**
 * Default-deny authorization helper.
 * @param context - Authorization context.
 * @returns Authorization decision.
 */
export function authorize(context: AuthorizationContext): AuthorizationDecision {
  if (context.principal.tenantId !== context.resource.tenantId) {
    return {
      action: context.action,
      allowed: false,
      reason: 'tenant_mismatch',
    };
  }

  if (!context.principal.roles.includes('operator')) {
    return {
      action: context.action,
      allowed: false,
      reason: 'role_missing',
    };
  }

  if (context.action === Action.TaskDelete) {
    return {
      action: context.action,
      allowed: false,
      reason: 'destructive_action_requires_guardrail',
    };
  }

  return {
    action: context.action,
    allowed: true,
  };
}

/**
 * Chain-of-responsibility guardrail evaluator.
 * @public
 */
export class LayeredGuardrailChain {
  readonly #auditSink: AuditSinkPort | undefined;
  readonly #guardrails: readonly Guardrail[];

  /**
   * Creates a guardrail chain.
   * @param guardrails - Ordered guardrail layers.
   * @param options - Chain options.
   */
  public constructor(guardrails: readonly Guardrail[], options: LayeredGuardrailChainOptions = {}) {
    this.#auditSink = options.auditSink;
    this.#guardrails = guardrails;
  }

  /**
   * Evaluates guardrails in order and short-circuits on deny.
   * @param context - Authorization context.
   * @returns First deny decision or final allow decision.
   */
  public async evaluate(context: AuthorizationContext): Promise<AuthorizationDecision> {
    for (const guardrail of this.#guardrails) {
      const decision = await guardrail.evaluate(context);

      if (!decision.allowed) {
        await this.#appendAuthorizationAudit(context, decision);

        return decision;
      }
    }

    const decision = authorize(context);
    await this.#appendAuthorizationAudit(context, decision);

    return decision;
  }

  async #appendAuthorizationAudit(context: AuthorizationContext, decision: AuthorizationDecision): Promise<void> {
    await this.#auditSink?.append({
      action: `authorize:${decision.action}`,
      payload: {
        allowed: decision.allowed,
        reason: decision.reason ?? 'allowed',
      },
      principalId: context.principal.id,
      subjectRef: context.resource.id,
      tenantId: context.principal.tenantId,
    });
  }
}

/**
 * In-memory hash-chained audit sink.
 * @public
 */
export class HashChainedAuditSink implements AuditSinkPort {
  readonly #records: AuditChainRecord[] = [];

  /**
   * Captured audit chain records.
   * @returns Immutable chain view.
   */
  public get records(): readonly AuditChainRecord[] {
    return this.#records;
  }

  /**
   * Appends an audit entry and computes its chain hash.
   * @param entry - Audit entry.
   * @returns Resolves when appended.
   */
  public append(entry: AuditEntry): Promise<void> {
    const previousHash = this.#records.at(-1)?.hash ?? genesisHash;
    const sequence = this.#records.length + 1;
    const hash = computeAuditHash(previousHash, sequence, entry);
    this.#records.push({ entry, hash, previousHash, sequence });

    return Promise.resolve();
  }

  /**
   * Verifies the current audit chain.
   * @returns `true` when the chain is unbroken.
   */
  public verify(): boolean {
    return verifyAuditChain(this.#records);
  }
}

const genesisHash = '0'.repeat(64);

/**
 * Verifies a hash-chained audit record sequence.
 * @param records - Chain records to verify.
 * @returns `true` when the chain is unbroken.
 */
export function verifyAuditChain(records: readonly AuditChainRecord[]): boolean {
  let previousHash = genesisHash;

  for (const record of records) {
    if (record.previousHash !== previousHash) {
      return false;
    }

    if (record.hash !== computeAuditHash(record.previousHash, record.sequence, record.entry)) {
      return false;
    }

    previousHash = record.hash;
  }

  return true;
}

function computeAuditHash(previousHash: string, sequence: number, entry: AuditEntry): string {
  return createHash('sha256')
    .update(`${previousHash}:${sequence}:${canonicalJson(entry)}`)
    .digest('hex');
}

function signApprovalPayload(secret: string, payload: ApprovalTokenPayload): string {
  return createHmac('sha256', secret)
    .update(
      canonicalJson({
        argumentsHash: payload.argumentsHash,
        expiresAtEpochMs: payload.expiresAtEpochMs,
        issuedAtEpochMs: payload.issuedAtEpochMs,
        nonce: payload.nonce,
        tenantId: payload.tenantId,
        toolName: payload.toolName,
      }),
    )
    .digest('hex');
}

function timingSafeHexEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');

  return leftBuffer.byteLength === rightBuffer.byteLength && timingSafeEqual(leftBuffer, rightBuffer);
}

function canonicalJson(value: unknown): string {
  if (value === undefined) {
    return '"__undefined__"';
  }

  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }

  const object = value as Readonly<Record<string, unknown>>;

  return `{${Object.keys(object)
    .toSorted()
    .map((key) => {
      // eslint-disable-next-line security/detect-object-injection -- Keys are enumerated from the same object being serialized.
      const serialized = canonicalJson(object[key]);

      return `${JSON.stringify(key)}:${serialized}`;
    })
    .join(',')}}`;
}
