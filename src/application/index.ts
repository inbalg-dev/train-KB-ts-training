/**
 * Application layer barrel — pure use-cases that depend only on `@ports/*`.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §11.5. Application
 * MUST NOT import `@adapters/`, `@runtime/`, or `@controllers/` (enforced
 * by `dependency-cruiser` `application-no-*` rules and
 * `import-x/no-restricted-paths` zones).
 *
 * Only the contracts loader lands during P1; agent-api, agent-card, auth,
 * invocation, models, rca-codefix, tasks land in P2 per the §11.5 tree.
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';
import type { PiiRedactorPort } from '@ports/index.js';

export {
  AGENT_CONTRACT_REQUIRED_FILES,
  AgentContractsDirectoryNotFoundError,
  CONTRACT_REQUIRED_FILES,
  ContractBundleSchema,
  ContractFileEntrySchema,
  ContractsError,
  ContractsMissingFilesError,
  extractAgentSummaryFromBundle,
  extractOrchestrationRelationships,
  extractSkills,
  extractSoulDescription,
  loadAgentContractBundle,
  loadAgentContractBundles,
  loadContractBundle,
  toAgentContractsReference,
} from './contracts/index.js';
export type {
  AgentContractRequiredFile,
  AgentContractsReference,
  ContractBundle,
  ContractDerivedAgentSummary,
  ContractFileBytes,
  ContractFileEntry,
  ContractRequiredFile,
  LoadContractBundleOptions,
} from './contracts/index.js';
export {
  DEFAULT_INVOCATION_DEFAULTS,
  InvocationService,
  parseInvocationPayload,
  toInvocationResultPayload,
} from './invocation.js';
export type {
  InvocationHandler,
  InvocationOutcome,
  InvocationPayload,
  InvocationRequest,
  InvocationResult,
  InvocationResultPayload,
  InvocationServiceOptions,
  ParseInvocationPayloadOptions,
} from './invocation.js';

/**
 * Bearer-token verification options.
 * @public
 */
export interface VerifyBearerTokenOptions {
  readonly audience: string;
  readonly issuer: string;
  readonly nowEpochSeconds: number;
  readonly secret: string;
}

/**
 * Authenticated principal returned by {@link verifyBearerToken}.
 * @public
 */
export interface VerifiedPrincipal {
  readonly principalId: string;
  readonly role: string;
  readonly tenantId: string;
}

/**
 * RCA-codefix workflow state.
 * @public
 */
export type RcaCodefixState = 'patch_ready' | 'approved';

/**
 * RCA-codefix artifact.
 * @public
 */
export interface RcaCodefixArtifact {
  readonly artifactId: string;
  readonly content: string;
  readonly type: 'patch';
}

/**
 * RCA-codefix workflow record.
 * @public
 */
export interface RcaCodefixWorkflow {
  readonly approvedBy?: string;
  readonly artifacts: readonly RcaCodefixArtifact[];
  readonly problem: string;
  readonly runId: string;
  readonly state: RcaCodefixState;
  readonly tenantId: string;
  readonly workflowId: string;
}

/**
 * RCA-codefix workflow repository.
 * @public
 */
export interface RcaCodefixRepository {
  findById: (tenantId: string, workflowId: string) => Promise<RcaCodefixWorkflow | undefined>;
  save: (workflow: RcaCodefixWorkflow) => Promise<void>;
}

/**
 * In-memory RCA-codefix repository for seeded tests.
 * @public
 */
export class InMemoryRcaCodefixRepository implements RcaCodefixRepository {
  readonly #workflows = new Map<string, RcaCodefixWorkflow>();

  /**
   * Saves a workflow.
   * @param workflow - Workflow record.
   * @returns Resolves when saved.
   */
  public save(workflow: RcaCodefixWorkflow): Promise<void> {
    this.#workflows.set(rcaWorkflowKey(workflow.tenantId, workflow.workflowId), workflow);
    return Promise.resolve();
  }

  /**
   * Finds a workflow by tenant and id.
   * @param tenantId - Tenant identifier.
   * @param workflowId - Workflow identifier.
   * @returns Matching workflow, if present.
   */
  public findById(tenantId: string, workflowId: string): Promise<RcaCodefixWorkflow | undefined> {
    return Promise.resolve(this.#workflows.get(rcaWorkflowKey(tenantId, workflowId)));
  }
}

/**
 * RCA-codefix service options.
 * @public
 */
export interface RcaCodefixServiceOptions {
  readonly piiRedactor?: PiiRedactorPort;
  readonly repository: RcaCodefixRepository;
  readonly seededPatch: string;
}

/**
 * RCA-codefix start request.
 * @public
 */
export interface RcaCodefixStartRequest {
  readonly problem: string;
  readonly runId: string;
  readonly tenantId: string;
}

/**
 * RCA-codefix workflow lookup request.
 * @public
 */
export interface RcaCodefixLookupRequest {
  readonly tenantId: string;
  readonly workflowId: string;
}

/**
 * RCA-codefix approval request.
 * @public
 */
export interface RcaCodefixApprovalRequest extends RcaCodefixLookupRequest {
  readonly approverId: string;
}

/**
 * RCA-generated dependency addition.
 * @public
 */
export interface RcaPatchDependencyAddition {
  readonly name: string;
  readonly signatureVerified: boolean;
  readonly version: string;
}

/**
 * RCA patch validation input.
 * @public
 */
export interface RcaPatchValidationInput {
  readonly dependencies: readonly RcaPatchDependencyAddition[];
  readonly patch: string;
  readonly piiRedactor: PiiRedactorPort;
}

/**
 * RCA patch validation result.
 * @public
 */
export interface RcaPatchValidationResult {
  readonly patch: string;
  readonly redacted: boolean;
}

/**
 * RCA patch validation error.
 * @public
 */
export class RcaPatchValidationError extends Error {
  readonly dependencyName: string;

  /**
   * Creates an RCA patch validation error.
   * @param dependencyName - Rejected dependency name.
   */
  public constructor(dependencyName: string) {
    super(`RCA patch dependency is not signature verified: ${dependencyName}`);
    this.name = 'RcaPatchValidationError';
    this.dependencyName = dependencyName;
  }
}

/**
 * Protocol-neutral RCA-codefix workflow service.
 * @public
 */
export class RcaCodefixService {
  readonly #piiRedactor: PiiRedactorPort | undefined;
  readonly #repository: RcaCodefixRepository;
  readonly #seededPatch: string;

  /**
   * Creates the service.
   * @param options - Service options.
   */
  public constructor(options: RcaCodefixServiceOptions) {
    this.#piiRedactor = options.piiRedactor;
    this.#repository = options.repository;
    this.#seededPatch = options.seededPatch;
  }

  /**
   * Starts a seeded RCA-codefix workflow.
   * @param request - Start request.
   * @returns Created workflow.
   */
  public async start(request: RcaCodefixStartRequest): Promise<RcaCodefixWorkflow> {
    const workflowId = randomUUID();
    const workflow: RcaCodefixWorkflow = {
      artifacts: [
        {
          artifactId: `${workflowId}:patch`,
          content: this.#piiRedactor?.redact(this.#seededPatch) ?? this.#seededPatch,
          type: 'patch',
        },
      ],
      problem: request.problem,
      runId: request.runId,
      state: 'patch_ready',
      tenantId: request.tenantId,
      workflowId,
    };

    await this.#repository.save(workflow);
    return workflow;
  }

  /**
   * Returns workflow status.
   * @param request - Lookup request.
   * @returns Workflow status.
   * @throws Error when the workflow does not exist.
   */
  public async status(request: RcaCodefixLookupRequest): Promise<RcaCodefixWorkflow> {
    return this.#requireWorkflow(request);
  }

  /**
   * Fetches workflow artifacts.
   * @param request - Lookup request.
   * @returns Workflow artifacts.
   * @throws Error when the workflow does not exist.
   */
  public async artifacts(request: RcaCodefixLookupRequest): Promise<readonly RcaCodefixArtifact[]> {
    const workflow = await this.#requireWorkflow(request);

    return workflow.artifacts;
  }

  /**
   * Approves the generated patch for PR submission.
   * @param request - Approval request.
   * @returns Approved workflow.
   * @throws Error when the workflow does not exist.
   */
  public async approvePr(request: RcaCodefixApprovalRequest): Promise<RcaCodefixWorkflow> {
    const workflow = await this.#requireWorkflow(request);
    const approved = {
      ...workflow,
      approvedBy: request.approverId,
      state: 'approved' as const,
    };

    await this.#repository.save(approved);
    return approved;
  }

  async #requireWorkflow(request: RcaCodefixLookupRequest): Promise<RcaCodefixWorkflow> {
    const workflow = await this.#repository.findById(request.tenantId, request.workflowId);

    if (workflow === undefined) {
      throw new Error(`RCA-codefix workflow not found: ${request.workflowId}`);
    }

    return workflow;
  }
}

/**
 * Validates and redacts an RCA-generated patch.
 * @param input - Patch validation input.
 * @returns Redacted patch result.
 * @throws {@link RcaPatchValidationError} When a dependency addition is unsigned.
 */
export function validateRcaGeneratedPatch(input: RcaPatchValidationInput): RcaPatchValidationResult {
  const unsignedDependency = input.dependencies.find((dependency) => !dependency.signatureVerified);

  if (unsignedDependency !== undefined) {
    throw new RcaPatchValidationError(unsignedDependency.name);
  }

  const redactedPatch = input.piiRedactor.redact(input.patch);

  return {
    patch: redactedPatch,
    redacted: redactedPatch !== input.patch,
  };
}

const JwtPayloadSchema = z.object({
  aud: z.string(),
  exp: z.number().int(),
  iat: z.number().int().optional(),
  iss: z.string(),
  nbf: z.number().int().optional(),
  role: z.string(),
  sub: z.string().min(1),
  tenant_id: z.string().min(1),
});

/**
 * Verifies an HMAC-SHA256 Bearer token fixture and returns application auth data.
 * @param authorization - Authorization header value (`Bearer <jwt>`).
 * @param options - Verification options.
 * @returns Verified principal.
 * @throws Error when the token is malformed, expired, or fails issuer/audience/signature validation.
 */
export function verifyBearerToken(authorization: string, options: VerifyBearerTokenOptions): VerifiedPrincipal {
  const token = authorization.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : authorization;
  const [encodedHeader, encodedPayload, encodedSignature] = token.split('.');

  if (encodedHeader === undefined || encodedPayload === undefined || encodedSignature === undefined) {
    throw new Error('invalid bearer token shape');
  }

  const header = z
    .object({
      alg: z.literal('HS256'),
      typ: z.literal('JWT'),
    })
    .parse(JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')));
  const expected = createHmac('sha256', options.secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');

  if (!timingSafeStringEqual(encodedSignature, expected)) {
    throw new Error(`invalid bearer token signature for ${header.typ}`);
  }

  const payload = JwtPayloadSchema.parse(JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')));

  if (payload.iss !== options.issuer || payload.aud !== options.audience) {
    throw new Error('invalid bearer token issuer or audience');
  }

  if (payload.nbf !== undefined && payload.nbf > options.nowEpochSeconds) {
    throw new Error('bearer token is not yet valid');
  }

  if (payload.exp <= options.nowEpochSeconds) {
    throw new Error('bearer token expired');
  }

  return {
    principalId: payload.sub,
    role: payload.role,
    tenantId: payload.tenant_id,
  };
}

/**
 * Builds a canonical, byte-stable agent card JSON string.
 * @param value - Agent-card-compatible value.
 * @returns Stable JSON representation.
 */
export function buildAgentCard(value: unknown): string {
  return stableStringify(value);
}

function timingSafeStringEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);

  return leftBytes.byteLength === rightBytes.byteLength && timingSafeEqual(leftBytes, rightBytes);
}

function rcaWorkflowKey(tenantId: string, workflowId: string): string {
  return `${tenantId}:${workflowId}`;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }

  const object = value as Readonly<Record<string, unknown>>;
  return `{${Object.keys(object)
    .toSorted()
    .map((key) => {
      // eslint-disable-next-line security/detect-object-injection -- Keys are enumerated from the same object being serialized.
      const serialized = stableStringify(object[key]);

      return `${JSON.stringify(key)}:${serialized}`;
    })
    .join(',')}}`;
}
