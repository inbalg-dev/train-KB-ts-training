/**
 * Application layer for `hello_agent`.
 *
 * Implements the deterministic 2-node LangGraph (`plan` → `respond`)
 * documented in `contracts/ORCHESTRATION.md`, plus the protocol-neutral
 * `HelloAgentService` the JSON-RPC dispatcher invokes. No I/O, no
 * globals, no side effects at import time.
 *
 * `hello_agent` is the first end-to-end agent in this pod and is
 * intended to be the reference implementation a future `_template`
 * scaffold is derived from. It renders tone-specific greetings and
 * integrates the pod's PII redactor, artifact scanner, and WORM
 * artifact store.
 * @public
 */
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';

import { LocalObjectArtifactAdapter } from '@adapters/index.js';
import { ArtifactScannerPipeline, InMemoryAuditBucketAdapter } from '@artifacts/index.js';
import type { ArtifactScanResult } from '@artifacts/index.js';
import type { LlmProviderPort } from '@ports/index.js';
import type { PiiRedactorPort } from '@ports/index.js';

import { AGENT_NAME, AGENT_VERSION, HELLO_SYSTEM_PROMPT } from './constants.js';

const HelloToneSchema = z.enum(['friendly', 'formal', 'enthusiastic']);

/**
 * Allowed tones for the `hello/say` request.
 * @public
 */
export type HelloTone = z.infer<typeof HelloToneSchema>;

/**
 * Schema for `hello/say` JSON-RPC params.
 * @public
 */
export const HelloSayRequestSchema = z.object({
  tenantId: z.string().min(1).default('tenant-a'),
  name: z.string().min(1),
  tone: HelloToneSchema.default('friendly'),
});

/**
 * Validated `hello/say` request.
 * @public
 */
export type HelloSayRequest = z.infer<typeof HelloSayRequestSchema>;

/**
 * Schema for `hello/status` JSON-RPC params.
 * @public
 */
export const HelloStatusRequestSchema = z.object({
  runId: z.string().min(1),
});

/**
 * Validated `hello/status` request.
 * @public
 */
export type HelloStatusRequest = z.infer<typeof HelloStatusRequestSchema>;

/**
 * The result returned by a single LangGraph run.
 * @public
 */
export interface HelloAgentRun {
  readonly runId: string;
  readonly tenantId: string;
  readonly name: string;
  readonly tone: HelloTone;
  readonly greeting: string;
  readonly state: 'completed';
  readonly nodeTrace: readonly string[];
  readonly agentName: typeof AGENT_NAME;
  readonly agentVersion: typeof AGENT_VERSION;
  readonly completedAt: string;
  readonly redacted: boolean;
  readonly artifact: HelloAgentArtifactRecord;
}

/**
 * Artifact record returned alongside each completed run.
 *
 * Captures the pod's artifact-pipeline evidence (sha256, scanner
 * status, content type) so consumers can fetch the stored greeting
 * later and verify it has not been tampered with.
 * @public
 */
export interface HelloAgentArtifactRecord {
  readonly artifactId: string;
  readonly contentType: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly uri: string;
  readonly scannerStatus: ArtifactScanResult['status'];
}

const HelloGraphState = Annotation.Root({
  name: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  tone: Annotation<HelloTone>({
    reducer: (_, next) => next,
    default: () => 'friendly',
  }),
  plan: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  greeting: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  trace: Annotation<readonly string[]>({
    reducer: (current, next) => [...current, ...next],
    default: () => [],
  }),
});

/**
 * Logical state shape consumed by callers (without LangGraph's internal channel decorators).
 * @public
 */
export interface HelloGraphStateValues {
  readonly name: string;
  readonly tone: HelloTone;
  readonly plan: string;
  readonly greeting: string;
  readonly trace: readonly string[];
}

/**
 * Compiled LangGraph as exposed to callers — only the `invoke` surface is needed.
 * @public
 */
export interface HelloAgentCompiledGraph {
  readonly invoke: (input: { name: string; tone: HelloTone }) => Promise<HelloGraphStateValues>;
}

/**
 * Options for {@link buildHelloAgentGraph}.
 * @public
 */
export interface BuildHelloAgentGraphOptions {
  readonly llmProvider?: LlmProviderPort | undefined;
}

/**
 * Builds the `hello_agent` LangGraph.
 *
 * When an `LlmProviderPort` is supplied the `respondNode` calls the
 * LLM to generate the greeting (like `lang_detect` in the Python pod).
 * Without a provider the graph falls back to a deterministic switch.
 * @param options - Graph build options.
 * @returns Compiled LangGraph instance ready to `invoke`.
 * @public
 */
export function buildHelloAgentGraph(options: BuildHelloAgentGraphOptions = {}): HelloAgentCompiledGraph {
  const { llmProvider } = options;

  const graph = new StateGraph(HelloGraphState)
    .addNode('planNode', (state) => ({
      plan: `Greet ${state.name} in a ${state.tone} tone.`,
      trace: ['plan'],
    }))
    .addNode('respondNode', async (state) => {
      const greeting = llmProvider
        ? await generateGreetingViaLlm(llmProvider, state.name, state.tone)
        : renderGreeting(state.name, state.tone);
      return { greeting, trace: ['respond'] };
    })
    .addEdge(START, 'planNode')
    .addEdge('planNode', 'respondNode')
    .addEdge('respondNode', END);
  const compiled = graph.compile();

  return {
    invoke: async (input): Promise<HelloGraphStateValues> => {
      const result = (await compiled.invoke({
        name: input.name,
        tone: input.tone,
      })) as HelloGraphStateValues;
      return result;
    },
  };
}

async function generateGreetingViaLlm(llmProvider: LlmProviderPort, name: string, tone: HelloTone): Promise<string> {
  const response = await llmProvider.complete({
    model: '',
    messages: [
      { role: 'system', content: HELLO_SYSTEM_PROMPT },
      { role: 'user', content: `Name: ${name}\nTone: ${tone}` },
    ],
    temperature: 0.7,
    maxTokens: 128,
  });
  return response.content.trim();
}

function renderGreeting(name: string, tone: HelloTone): string {
  switch (tone) {
    case 'formal': {
      return `Good day, ${name}.`;
    }
    case 'enthusiastic': {
      return `Hey ${name} — great to see you!`;
    }
    case 'friendly': {
      return `Hello, ${name}!`;
    }
  }
}

function renderGreetingArtifact(input: {
  readonly runId: string;
  readonly tenantId: string;
  readonly tone: HelloTone;
  readonly greeting: string;
  readonly completedAt: string;
}): string {
  return [
    '# hello_agent greeting',
    '',
    `- run id: \`${input.runId}\``,
    `- tenant: \`${input.tenantId}\``,
    `- tone: \`${input.tone}\``,
    `- completed: \`${input.completedAt}\``,
    '',
    '## Greeting',
    '',
    input.greeting,
    '',
  ].join('\n');
}

/**
 * Run table abstraction; the default in-memory implementation lives below.
 * @public
 */
export interface HelloAgentRunRepository {
  save: (run: HelloAgentRun) => Promise<void>;
  findById: (runId: string) => Promise<HelloAgentRun | undefined>;
}

/**
 * In-memory run repository for tests, smoke runs, and the default service.
 * @public
 */
export class InMemoryHelloAgentRunRepository implements HelloAgentRunRepository {
  readonly #runs = new Map<string, HelloAgentRun>();

  /**
   * Persists a run.
   * @param run - Completed LangGraph run.
   * @returns Resolves when stored.
   */
  public save(run: HelloAgentRun): Promise<void> {
    this.#runs.set(run.runId, run);
    return Promise.resolve();
  }

  /**
   * Looks up a run by id.
   * @param runId - Run identifier.
   * @returns The stored run, or undefined when missing.
   */
  public findById(runId: string): Promise<HelloAgentRun | undefined> {
    return Promise.resolve(this.#runs.get(runId));
  }
}

/**
 * Service options for {@link HelloAgentService}.
 * @public
 */
export interface HelloAgentServiceOptions {
  readonly graph?: HelloAgentCompiledGraph;
  readonly repository?: HelloAgentRunRepository;
  readonly clock?: () => Date;
  readonly idGenerator?: () => string;
  /**
   * Optional LLM provider (`@ports/LlmProviderPort`). When supplied the
   * LangGraph respond node calls the LLM to generate greetings instead
   * of using the deterministic switch. Mirrors `lang_detect` in the
   * Python pod.
   */
  readonly llmProvider?: LlmProviderPort;
  /**
   * Optional PII redactor (`@ports/PiiRedactorPort`). When supplied the
   * service redacts the inbound `name` before invoking the LangGraph
   * and the redacted form is what appears in the greeting and the
   * stored artifact.
   */
  readonly piiRedactor?: PiiRedactorPort;
  /**
   * Optional artifact scanner pipeline (`@artifacts/ArtifactScannerPipeline`).
   * Defaults to a permissive pipeline accepting `text/markdown` up to
   * 1 MiB so the agent works out-of-the-box in tests.
   */
  readonly artifactScanner?: ArtifactScannerPipeline;
  /**
   * Optional WORM artifact store (`@adapters/LocalObjectArtifactAdapter`).
   * Defaults to a fresh per-process directory under the OS temp dir.
   */
  readonly artifactStore?: LocalObjectArtifactAdapter;
}

/**
 * Protocol-neutral application service exercised by the JSON-RPC dispatcher.
 *
 * The service wraps the compiled LangGraph so callers do not depend on
 * LangGraph types directly. Tests and certification scenarios go through
 * this surface.
 * @public
 */
export class HelloAgentService {
  readonly #graph: HelloAgentCompiledGraph;
  readonly #repository: HelloAgentRunRepository;
  readonly #clock: () => Date;
  readonly #idGenerator: () => string;
  readonly #piiRedactor: PiiRedactorPort | undefined;
  readonly #artifactScanner: ArtifactScannerPipeline;
  readonly #artifactStore: LocalObjectArtifactAdapter;

  /**
   * Creates the service with sensible defaults for the runtime path.
   * @param options - Service options.
   */
  public constructor(options: HelloAgentServiceOptions = {}) {
    this.#graph = options.graph ?? buildHelloAgentGraph({ llmProvider: options.llmProvider });
    this.#repository = options.repository ?? new InMemoryHelloAgentRunRepository();
    this.#clock = options.clock ?? ((): Date => new Date());
    this.#idGenerator = options.idGenerator ?? ((): string => `hello-${randomUUID()}`);
    this.#piiRedactor = options.piiRedactor;
    this.#artifactScanner =
      options.artifactScanner ??
      new ArtifactScannerPipeline({
        allowedMimeTypes: ['text/markdown'],
        knownBadSha256: [],
        maxSizeBytes: 1_048_576,
        audit: new InMemoryAuditBucketAdapter(),
      });
    this.#artifactStore =
      options.artifactStore ??
      new LocalObjectArtifactAdapter({
        root: path.join(tmpdir(), 'va-op-alpha-ts', 'hello-agent', 'artifacts'),
        ...(options.piiRedactor === undefined ? {} : { piiRedactor: options.piiRedactor }),
      });
  }

  /**
   * Executes the LangGraph for a `hello/say` request.
   *
   * Pipeline:
   * 1. Redact the inbound `name` through `@ports/PiiRedactorPort` (if supplied).
   * 2. Invoke the LangGraph (`plan` → `respond`) with the redacted name.
   * 3. Scan the rendered greeting through `@artifacts/ArtifactScannerPipeline`.
   * 4. Persist the greeting through `@adapters/LocalObjectArtifactAdapter` (WORM).
   * 5. Save the run to the in-process repository for `hello/status` lookups.
   * @param request - Validated say request.
   * @returns The completed run record (includes the artifact reference).
   */
  public async say(request: HelloSayRequest): Promise<HelloAgentRun> {
    const safeName = this.#piiRedactor?.redact(request.name) ?? request.name;
    const redacted = safeName !== request.name;
    const finalState = await this.#graph.invoke({
      name: safeName,
      tone: request.tone,
    });
    const runId = this.#idGenerator();
    const completedAt = this.#clock().toISOString();
    const artifact = await this.#persistGreeting({
      runId,
      tenantId: request.tenantId,
      tone: request.tone,
      greeting: finalState.greeting,
      completedAt,
    });
    const run: HelloAgentRun = {
      runId,
      tenantId: request.tenantId,
      name: safeName,
      tone: request.tone,
      greeting: finalState.greeting,
      state: 'completed',
      nodeTrace: finalState.trace,
      agentName: AGENT_NAME,
      agentVersion: AGENT_VERSION,
      completedAt,
      redacted,
      artifact,
    };

    await this.#repository.save(run);
    return run;
  }

  async #persistGreeting(input: {
    readonly runId: string;
    readonly tenantId: string;
    readonly tone: HelloTone;
    readonly greeting: string;
    readonly completedAt: string;
  }): Promise<HelloAgentArtifactRecord> {
    const artifactId = `${input.runId}.md`;
    const markdown = renderGreetingArtifact(input);
    const content = Buffer.from(markdown, 'utf8');
    const scan = await this.#artifactScanner.scan({
      content,
      contentType: 'text/markdown',
      filename: artifactId,
      tenantId: input.tenantId,
    });

    if (scan.status !== 'pass') {
      throw new Error(`hello_agent artifact rejected by scanner pipeline: ${scan.reason} (${scan.message})`);
    }

    const stored = await this.#artifactStore.write({
      artifactId,
      content,
      contentType: 'text/markdown',
      tenantId: input.tenantId,
    });

    return {
      artifactId: stored.artifactId,
      contentType: stored.contentType,
      sha256: scan.sha256,
      sizeBytes: stored.sizeBytes,
      uri: stored.uri,
      scannerStatus: scan.status,
    };
  }

  /**
   * Reads a previously-completed run by id.
   * @param request - Validated status request.
   * @returns The stored run.
   * @throws Error when the run is unknown to this process.
   */
  public async status(request: HelloStatusRequest): Promise<HelloAgentRun> {
    const run = await this.#repository.findById(request.runId);

    if (run === undefined) {
      throw new Error(`hello_agent run not found: ${request.runId}`);
    }

    return run;
  }
}
