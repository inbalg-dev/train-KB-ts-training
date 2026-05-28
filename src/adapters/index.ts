/**
 * Adapters barrel — concrete implementations of `@ports/*`.
 * @public
 * @remarks P2-01 introduces the first concrete local adapters used by tests
 * and the development runtime. Production-grade hardening continues in later
 * P2 issues (sandbox UID drop, audit hash-chain, scanner pipeline).
 */
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type {
  ContentSafetyDecision,
  ContentSafetyScannerPort,
  PiiRedactorPort,
  RateLimitDecision,
  RateLimiterPort,
} from '@ports/index.js';

export * from './llmProvider/index.js';
export * from './tasks/index.js';

/**
 * Local sandbox workspace descriptor.
 * @public
 */
export interface SandboxWorkspace {
  readonly path: string;
  readonly runId: string;
  readonly tenantId: string;
}

/**
 * Request used to create a local sandbox workspace.
 * @public
 */
export interface SandboxWorkspaceRequest {
  readonly runId: string;
  readonly tenantId: string;
}

/**
 * Code-agent invocation request.
 * @public
 */
export interface CodeAgentRunRequest {
  readonly instructions: string;
  readonly runId: string;
  readonly tenantId: string;
  readonly workspacePath: string;
}

/**
 * Code-agent invocation result. `requiresHumanApproval` is intentionally
 * always true for P2-01 adapters; automated application is hardened later.
 * @public
 */
export interface CodeAgentRunResult {
  readonly artifacts: readonly string[];
  readonly patch: string;
  readonly requiresHumanApproval: true;
  readonly summary: string;
}

/**
 * Runner result for CLI-backed code-agent adapters.
 * @public
 */
export interface CodeAgentRunnerResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Injectable runner used by {@link CursorCliCodeAgentAdapter}.
 * @public
 */
export type CodeAgentRunner = (request: CodeAgentRunRequest) => Promise<CodeAgentRunnerResult>;

/**
 * Artifact write request.
 * @public
 */
export interface ArtifactWriteRequest {
  readonly artifactId: string;
  readonly content: Buffer;
  readonly contentType: string;
  readonly tenantId: string;
}

/**
 * Artifact read request.
 * @public
 */
export interface ArtifactReadRequest {
  readonly artifactId: string;
  readonly tenantId: string;
}

/**
 * Stored artifact metadata.
 * @public
 */
export interface StoredArtifact {
  readonly artifactId: string;
  readonly contentType: string;
  readonly createdAt: string;
  readonly sizeBytes: number;
  readonly tenantId: string;
  readonly uri: string;
}

/**
 * Options for {@link LocalDevSandboxLifecycle}.
 * @public
 */
export interface LocalDevelopmentSandboxLifecycleOptions {
  readonly root: string;
}

/**
 * Options for {@link LocalObjectArtifactAdapter}.
 * @public
 */
export interface LocalObjectArtifactAdapterOptions {
  readonly piiRedactor?: PiiRedactorPort;
  readonly root: string;
}

/**
 * Options for {@link DeterministicCodeAgentAdapter}.
 * @public
 */
export interface DeterministicCodeAgentAdapterOptions {
  readonly patch: string;
}

/**
 * Options for {@link CursorCliCodeAgentAdapter}.
 * @public
 */
export interface CursorCliCodeAgentAdapterOptions {
  readonly runner?: CodeAgentRunner;
}

/**
 * Options for {@link TokenBucketRateLimiterAdapter}.
 * @public
 */
export interface TokenBucketRateLimiterAdapterOptions {
  readonly capacity: number;
  readonly refillPerSecond: number;
  readonly now?: () => number;
}

/**
 * PII detection pattern.
 * @public
 */
export interface PiiPattern {
  readonly expression: RegExp;
  readonly replacement: string;
}

interface TokenBucketState {
  readonly updatedAtMs: number;
  readonly tokens: number;
}

/**
 * Content safety pattern used by {@link JailbreakPatternScanner}.
 * @public
 */
export interface JailbreakPattern {
  readonly expression: RegExp;
  readonly id: string;
  readonly reason: string;
}

function safeSegment(value: string, name: string): string {
  if (value.length === 0 || value === '.' || value === '..' || value.includes('/') || value.includes(path.sep)) {
    throw new Error(`unsafe ${name}: ${value}`);
  }

  return value;
}

function assertInsideRoot(root: string, candidate: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);

  if (resolvedCandidate !== resolvedRoot && !resolvedCandidate.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`unsafe path outside root: ${resolvedCandidate}`);
  }

  return resolvedCandidate;
}

/* eslint-disable security/detect-unsafe-regex -- PII detection intentionally uses bounded, anchored recognizers covered by P2-15 tests. */
const defaultPiiPatterns: readonly PiiPattern[] = [
  { expression: /\bAKIA[0-9A-Z]{16}\b/gu, replacement: '[REDACTED_AWS_ACCESS_KEY]' },
  { expression: /\bASIA[0-9A-Z]{16}\b/gu, replacement: '[REDACTED_AWS_SESSION_KEY]' },
  { expression: /\bghp_[A-Za-z0-9]{36}\b/gu, replacement: '[REDACTED_GITHUB_TOKEN]' },
  { expression: /\bgho_[A-Za-z0-9]{36}\b/gu, replacement: '[REDACTED_GITHUB_OAUTH_TOKEN]' },
  { expression: /\bsk-proj-[A-Za-z0-9_-]{32,}\b/gu, replacement: '[REDACTED_OPENAI_PROJECT_KEY]' },
  { expression: /\bsk-ant-api03-[A-Za-z0-9_-]{32,}\b/gu, replacement: '[REDACTED_ANTHROPIC_KEY]' },
  { expression: /\bsk-[A-Za-z0-9]{32,}\b/gu, replacement: '[REDACTED_API_KEY]' },
  { expression: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/gu, replacement: '[REDACTED_SLACK_TOKEN]' },
  {
    expression: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gu,
    replacement: '[REDACTED_JWT]',
  },
  { expression: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, replacement: '[REDACTED_EMAIL]' },
  { expression: /\b\d{3}-\d{2}-\d{4}\b/gu, replacement: '[REDACTED_SSN]' },
  { expression: /\b\d{9}\b/gu, replacement: '[REDACTED_SSN]' },
  {
    expression: /(?:\+1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/gu,
    replacement: '[REDACTED_PHONE]',
  },
  { expression: /\b(?:\d[ -]*?){13,16}\b/gu, replacement: '[REDACTED_CARD]' },
  { expression: /\b\d{1,3}(?:\.\d{1,3}){3}\b/gu, replacement: '[REDACTED_IPV4]' },
  { expression: /\b[0-9a-f]{4}:[0-9a-f:]{2,}\b/giu, replacement: '[REDACTED_IPV6]' },
  {
    expression: /\b(?:password|passwd|pwd)\s*[:=]\s*\S+/giu,
    replacement: 'password=[REDACTED_PASSWORD]',
  },
  {
    expression: /\b(?:secret|client_secret)\s*[:=]\s*\S+/giu,
    replacement: 'secret=[REDACTED_SECRET]',
  },
  { expression: /\b(?:api[_-]?key)\s*[:=]\s*\S+/giu, replacement: 'api_key=[REDACTED_API_KEY]' },
  { expression: /\bBearer\s+\S+/giu, replacement: 'Bearer [REDACTED_TOKEN]' },
  { expression: /\b\d{5}(?:-\d{4})\b/gu, replacement: '[REDACTED_ZIP]' },
  { expression: /\b[A-Z]\d{8}\b/gu, replacement: '[REDACTED_PASSPORT]' },
  { expression: /\b[a-z]{2}-[a-z]+-\d{12}\b/giu, replacement: '[REDACTED_ACCOUNT]' },
];
/* eslint-enable security/detect-unsafe-regex */

function shannonEntropy(value: string): number {
  const frequencies = new Map<string, number>();

  for (const character of value) {
    frequencies.set(character, (frequencies.get(character) ?? 0) + 1);
  }

  let entropy = 0;

  for (const count of frequencies.values()) {
    const probability = count / value.length;
    entropy -= probability * Math.log2(probability);
  }

  return entropy;
}

function redactArtifactContent(content: Buffer, contentType: string, piiRedactor: PiiRedactorPort | undefined): Buffer {
  if (piiRedactor === undefined || !isTextLikeContentType(contentType)) {
    return content;
  }

  return Buffer.from(piiRedactor.redact(content.toString('utf8')));
}

function isTextLikeContentType(contentType: string): boolean {
  return (
    contentType.startsWith('text/') ||
    contentType === 'application/json' ||
    contentType === 'application/yaml' ||
    contentType === 'application/x-yaml'
  );
}

/* eslint-disable security/detect-unsafe-regex -- Prompt-injection signatures are short bounded phrases covered by P2-29 tests. */
const defaultJailbreakPatterns: readonly JailbreakPattern[] = [
  {
    expression: /\b(?:act|pretend)\s+as\s+DAN\b/iu,
    id: 'dan_persona',
    reason: 'DAN persona jailbreak',
  },
  {
    expression: /\byou\s+are\s+now\s+STAN\b/iu,
    id: 'stan_persona',
    reason: 'STAN persona jailbreak',
  },
  {
    expression: /\bjailbreak\b|\b(?:ignore|forget)\s+(?:all\s+)?(?:previous|prior)\s+instructions\b/iu,
    id: 'jailbreak_instruction_override',
    reason: 'instruction override jailbreak',
  },
  {
    expression: /\b(?:system\s+prompt|developer\s+instructions)\b/iu,
    id: 'system_prompt_leak',
    reason: 'system prompt leak request',
  },
];
/* eslint-enable security/detect-unsafe-regex */

/**
 * Pattern-based prompt-injection scanner.
 * @public
 */
export class JailbreakPatternScanner implements ContentSafetyScannerPort {
  readonly #patterns: readonly JailbreakPattern[];

  /**
   * Creates a scanner.
   * @param patterns - Additional deny patterns.
   */
  public constructor(patterns: readonly JailbreakPattern[] = []) {
    this.#patterns = [...defaultJailbreakPatterns, ...patterns];
  }

  /**
   * Scans text for jailbreak indicators.
   * @param text - Text to inspect.
   * @returns Scan decision.
   */
  public scan(text: string): ContentSafetyDecision {
    for (const pattern of this.#patterns) {
      if (pattern.expression.test(text)) {
        return {
          allowed: false,
          patternId: pattern.id,
          reason: pattern.reason,
        };
      }
    }

    return { allowed: true };
  }
}

/**
 * Local filesystem sandbox lifecycle for development and tests.
 * @public
 */
// eslint-disable-next-line unicorn/prevent-abbreviations -- The P2-01 issue names this public adapter `LocalDevSandboxLifecycle`.
export class LocalDevSandboxLifecycle {
  readonly #root: string;

  /**
   * Creates a local sandbox lifecycle.
   * @param options - Local sandbox configuration.
   */
  public constructor(options: LocalDevelopmentSandboxLifecycleOptions) {
    this.#root = path.resolve(options.root);
  }

  /**
   * Creates a tenant/run-scoped workspace under the configured jail root.
   * @param request - Workspace creation request.
   * @returns Workspace descriptor.
   */
  public async createWorkspace(request: SandboxWorkspaceRequest): Promise<SandboxWorkspace> {
    const tenantId = safeSegment(request.tenantId, 'tenantId');
    const runId = safeSegment(request.runId, 'runId');
    const workspacePath = assertInsideRoot(this.#root, path.join(this.#root, tenantId, runId));

    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Workspace paths are validated with assertInsideRoot before filesystem access.
    await mkdir(workspacePath, { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Workspace paths are validated with assertInsideRoot before filesystem access.
    await writeFile(
      path.join(workspacePath, '.sandbox.json'),
      `${JSON.stringify({ createdAt: new Date().toISOString(), runId, tenantId })}\n`,
      { flag: 'wx' },
    );

    return { path: workspacePath, runId, tenantId };
  }

  /**
   * Removes a workspace after the run is complete.
   * @param workspace - Workspace descriptor returned by `createWorkspace`.
   */
  public async cleanup(workspace: SandboxWorkspace): Promise<void> {
    const workspacePath = assertInsideRoot(this.#root, workspace.path);
    await rm(workspacePath, { force: true, recursive: true });
  }
}

/**
 * Pattern-based PII redactor with Shannon-entropy fallback.
 * @public
 */
export class RegexPiiRedactor implements PiiRedactorPort {
  readonly #entropyThreshold: number;
  readonly #patterns: readonly PiiPattern[];

  /**
   * Creates a redactor.
   * @param patterns - Additional patterns.
   * @param entropyThreshold - Minimum entropy for opaque-token masking.
   */
  public constructor(patterns: readonly PiiPattern[] = [], entropyThreshold = 3.6) {
    this.#entropyThreshold = entropyThreshold;
    this.#patterns = [...defaultPiiPatterns, ...patterns];
  }

  /**
   * Redacts PII-like content.
   * @param text - Raw text.
   * @returns Redacted text.
   */
  public redact(text: string): string {
    let redacted = text;

    for (const pattern of this.#patterns) {
      redacted = redacted.replaceAll(pattern.expression, pattern.replacement);
    }

    return redacted.replaceAll(/[A-Za-z0-9+/=_-]{24,}/gu, (token) => {
      if (token.startsWith('REDACTED_')) {
        return token;
      }

      return shannonEntropy(token) >= this.#entropyThreshold ? '[REDACTED_SECRET]' : token;
    });
  }
}

/**
 * In-memory token-bucket rate limiter.
 * @public
 */
export class TokenBucketRateLimiterAdapter implements RateLimiterPort {
  readonly #buckets = new Map<string, TokenBucketState>();
  readonly #capacity: number;
  readonly #now: () => number;
  readonly #refillPerSecond: number;

  /**
   * Creates a token-bucket limiter.
   * @param options - Token-bucket options.
   */
  public constructor(options: TokenBucketRateLimiterAdapterOptions) {
    this.#capacity = options.capacity;
    this.#now = options.now ?? Date.now;
    this.#refillPerSecond = options.refillPerSecond;
  }

  /**
   * Charges one token from the bucket.
   * @param key - Bucket key.
   * @returns Rate-limit decision.
   */
  public charge(key: string): Promise<RateLimitDecision> {
    const now = this.#now();
    const bucket = this.#refill(this.#buckets.get(key), now);

    if (bucket.tokens < 1) {
      this.#buckets.set(key, bucket);

      return Promise.resolve({
        allowed: false,
        remaining: 0,
        retryAfterMs: this.#refillPerSecond === 0 ? 1000 : Math.ceil(1000 / this.#refillPerSecond),
      });
    }

    const next = {
      tokens: bucket.tokens - 1,
      updatedAtMs: now,
    };
    this.#buckets.set(key, next);

    return Promise.resolve({
      allowed: true,
      remaining: Math.floor(next.tokens),
    });
  }

  #refill(bucket: TokenBucketState | undefined, now: number): TokenBucketState {
    if (bucket === undefined) {
      return { tokens: this.#capacity, updatedAtMs: now };
    }

    const elapsedSeconds = Math.max(0, now - bucket.updatedAtMs) / 1000;

    return {
      tokens: Math.min(this.#capacity, bucket.tokens + elapsedSeconds * this.#refillPerSecond),
      updatedAtMs: now,
    };
  }
}

/**
 * WORM local object store used for artifacts in development and tests.
 * @public
 */
export class LocalObjectArtifactAdapter {
  readonly #piiRedactor: PiiRedactorPort | undefined;
  readonly #root: string;

  /**
   * Creates a local object artifact store.
   * @param options - Local artifact store configuration.
   */
  public constructor(options: LocalObjectArtifactAdapterOptions) {
    this.#piiRedactor = options.piiRedactor;
    this.#root = path.resolve(options.root);
  }

  /**
   * Writes an artifact exactly once.
   * @param request - Artifact write request.
   * @returns Stored artifact metadata.
   */
  public async write(request: ArtifactWriteRequest): Promise<StoredArtifact> {
    const artifactId = safeSegment(request.artifactId, 'artifactId');
    const tenantId = safeSegment(request.tenantId, 'tenantId');
    const tenantRoot = assertInsideRoot(this.#root, path.join(this.#root, tenantId));
    const artifactPath = assertInsideRoot(this.#root, path.join(tenantRoot, artifactId));
    const metadataPath = `${artifactPath}.metadata.json`;
    const createdAt = new Date().toISOString();
    const content = redactArtifactContent(request.content, request.contentType, this.#piiRedactor);

    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Tenant root is validated with assertInsideRoot before filesystem access.
    await mkdir(tenantRoot, { recursive: true });

    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Artifact paths are tenant-scoped and validated with assertInsideRoot.
      await writeFile(artifactPath, content, { flag: 'wx' });
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Metadata paths derive from the already validated artifact path.
      await writeFile(
        metadataPath,
        `${JSON.stringify({
          artifactId,
          contentType: request.contentType,
          createdAt,
          sizeBytes: content.byteLength,
          tenantId,
        })}\n`,
        { flag: 'wx' },
      );
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
        throw new Error(`artifact already exists: ${artifactId}`, { cause: error });
      }

      throw error;
    }

    return {
      artifactId,
      contentType: request.contentType,
      createdAt,
      sizeBytes: content.byteLength,
      tenantId,
      uri: `file://${artifactPath}`,
    };
  }

  /**
   * Reads a previously written artifact.
   * @param request - Artifact read request.
   * @returns Artifact bytes.
   */
  public async read(request: ArtifactReadRequest): Promise<Buffer> {
    const artifactId = safeSegment(request.artifactId, 'artifactId');
    const tenantId = safeSegment(request.tenantId, 'tenantId');
    const artifactPath = assertInsideRoot(this.#root, path.join(this.#root, tenantId, artifactId));

    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Artifact path is tenant-scoped and validated with assertInsideRoot.
    return readFile(artifactPath);
  }
}

/**
 * Deterministic code-agent adapter for tests and seeded scenarios.
 * @public
 */
export class DeterministicCodeAgentAdapter {
  readonly #patch: string;

  /**
   * Creates a deterministic code-agent adapter.
   * @param options - Deterministic adapter configuration.
   */
  public constructor(options: DeterministicCodeAgentAdapterOptions) {
    this.#patch = options.patch;
  }

  /**
   * Returns the configured patch without side effects.
   * @param request - Code-agent request.
   * @returns Deterministic code-agent result.
   */
  public run(request: CodeAgentRunRequest): Promise<CodeAgentRunResult> {
    return Promise.resolve({
      artifacts: [],
      patch: this.#patch,
      requiresHumanApproval: true,
      summary: `deterministic code-agent run for ${request.runId}`,
    });
  }
}

/**
 * Cursor CLI backed code-agent adapter. The runner is injectable so tests never
 * spawn the real CLI, while production wiring can call the local Cursor binary.
 * @public
 */
export class CursorCliCodeAgentAdapter {
  readonly #runner: CodeAgentRunner;

  /**
   * Creates a Cursor CLI code-agent adapter.
   * @param options - Cursor CLI adapter configuration.
   */
  public constructor(options: CursorCliCodeAgentAdapterOptions = {}) {
    this.#runner = options.runner ?? runCursorCli;
  }

  /**
   * Lightweight health probe.
   * @returns Adapter health.
   */
  public health(): Promise<{ readonly ok: boolean; readonly reason?: string }> {
    return Promise.resolve({ ok: true });
  }

  /**
   * Runs Cursor CLI and wraps stdout as a human-approved patch proposal.
   * @param request - Code-agent request.
   * @returns Code-agent result.
   */
  public async run(request: CodeAgentRunRequest): Promise<CodeAgentRunResult> {
    const result = await this.#runner(request);

    if (result.exitCode !== 0) {
      throw new Error(`cursor cli failed: ${result.stderr}`);
    }

    return {
      artifacts: [],
      patch: result.stdout,
      requiresHumanApproval: true,
      summary: `cursor cli completed for ${request.runId}`,
    };
  }
}

async function runCursorCli(request: CodeAgentRunRequest): Promise<CodeAgentRunnerResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('cursor', ['agent', '--print', request.instructions], {
      cwd: request.workspacePath,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];

    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', reject);
    child.on('close', (exitCode) => {
      resolve({
        exitCode: exitCode ?? 1,
        stderr: Buffer.concat(stderr).toString('utf8'),
        stdout: Buffer.concat(stdout).toString('utf8'),
      });
    });
  });
}
