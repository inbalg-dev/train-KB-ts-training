/**
 * Orchestration bridge for `hello_agent`.
 *
 * Adapts the agent's protocol-neutral {@link HelloAgentService} surface
 * to the pod-wide {@link OrchestrationAgentService} protocol consumed by
 * the LangGraph orchestrator. Living inside the agent (not the
 * orchestration platform) keeps the dependency direction
 * `agent -> platform`, which is the direction
 * `.dependency-cruiser.cjs` allows.
 *
 * Exposes:
 *
 * - {@link HelloAgentOrchestrationService} — implements `execute(input)`
 *   by parsing the free-form `input` into a `hello/say` request.
 * - {@link buildHelloAgentOrchestrationEntry} — convenience that bundles
 *   the agent's `OrchestrationAgentSummary` with a freshly-built
 *   service, ready to pass into `OrchestratorEntryPoint`'s `agents`
 *   option.
 * @public
 */
import type {
  OrchestrationAgentContractFileReference,
  OrchestrationAgentService,
  OrchestrationAgentSummary,
  RegisteredOrchestrationAgent,
} from '@orchestration/index.js';

import { HelloAgentService } from './application.js';
import type { HelloSayRequest, HelloTone } from './application.js';
import { AGENT_NAME, AGENT_SKILL, AGENT_VERSION, A2A_METHOD_NAMESPACE, DEFAULT_SCOPES } from './constants.js';

const TONE_KEYWORDS: ReadonlyMap<RegExp, HelloTone> = new Map([
  [/\b(formal|formally|polite|politely|professional|professionally)\b/iu, 'formal'],
  [
    /\b(enthusiastic|enthusiastically|excited|excitedly|hype|energetic|energetically|energy|with\s+energy)\b/iu,
    'enthusiastic',
  ],
  [/\b(friendly|casual|casually|warm|warmly)\b/iu, 'friendly'],
]);

/**
 * Adapt the rich {@link HelloAgentService} to the orchestrator's narrow
 * `execute(input) -> string` protocol.
 *
 * The free-form `input` produced by the planner is parsed into a
 * structured `hello/say` request as follows:
 *
 * - `tone` is the first matching tone keyword (`formal`, `enthusiastic`,
 *   `friendly`); defaults to `friendly`.
 * - `name` is the trailing `to <Name>` / `for <Name>` capture, or — when
 *   no preposition matches — the literal input with tone keywords stripped.
 * - `tenantId` is sourced from the constructor option (defaults to `tenant-a`).
 *
 * The returned string is the rendered greeting (the same text persisted
 * to the agent's WORM artifact store).
 * @public
 */
export class HelloAgentOrchestrationService implements OrchestrationAgentService {
  readonly #service: HelloAgentService;
  readonly #tenantId: string;

  /**
   * Construct the bridge.
   * @param options - Construction options bundle (`service` to inject a
   *   pre-built `HelloAgentService`, `tenantId` to override the default
   *   tenant attached to each run).
   */
  public constructor(options: HelloAgentOrchestrationServiceOptions = {}) {
    this.#service = options.service ?? new HelloAgentService();
    this.#tenantId = options.tenantId ?? 'tenant-a';
  }

  /**
   * Parse `input`, dispatch through `HelloAgentService.say`, and return
   * the rendered greeting.
   * @param input - Free-form planner input (e.g. `"greet Ada formally"`).
   * @returns The rendered greeting text.
   */
  public async execute(input: string): Promise<string> {
    const request = parseSayRequest(input, this.#tenantId);
    const run = await this.#service.say(request);
    return run.greeting;
  }
}

/**
 * Construction options for {@link HelloAgentOrchestrationService}.
 * @public
 */
export interface HelloAgentOrchestrationServiceOptions {
  readonly service?: HelloAgentService;
  readonly tenantId?: string;
}

/**
 * Optional contracts fingerprint the composition root threads onto
 * the `hello_agent` orchestration summary so planner-facing context
 * and the wire-level AgentCard report the same bundle hash.
 * Supplying `derived` additionally overrides the summary's
 * `capabilities`, `description`, and `relationships` with values
 * extracted from the per-agent markdown contracts (`SKILLS.md`,
 * `SOUL.md`, `ORCHESTRATION.md`), matching the Python pod's
 * planner-context derivation. When omitted, the summary falls back
 * to `constants.ts` literals.
 * @public
 */
export interface HelloAgentOrchestrationSummaryContracts {
  readonly bundleSha256: string;
  readonly files?: readonly OrchestrationAgentContractFileReference[];
  readonly derived?: {
    readonly capabilities: readonly string[];
    readonly description: string;
    readonly relationships: readonly string[];
  };
}

/**
 * Build the {@link OrchestrationAgentSummary} for `hello_agent`.
 * @param contracts - Optional content-addressed contracts reference
 *   loaded from `src/agents/hello_agent/contracts/` by the composition
 *   root. When provided, the resulting summary carries
 *   `contractsBundleSha256` (and `contractsFiles`) so the orchestrator's
 *   planner context can cite the exact contract bundle this agent is
 *   pinned to.
 * @returns A frozen summary suitable for `OrchestrationAgentRegistry.register`.
 * @public
 */
export function buildHelloAgentOrchestrationSummary(
  contracts?: HelloAgentOrchestrationSummaryContracts,
): OrchestrationAgentSummary {
  const derived = contracts?.derived;
  const capabilities =
    derived !== undefined && derived.capabilities.length > 0
      ? Object.freeze([...derived.capabilities])
      : Object.freeze([AGENT_SKILL.name, AGENT_SKILL.description]);
  const description =
    derived !== undefined && derived.description.length > 0 ? derived.description : AGENT_SKILL.description;
  const relationships =
    derived !== undefined && derived.relationships.length > 0
      ? Object.freeze([...derived.relationships])
      : Object.freeze([...DEFAULT_SCOPES].toSorted());
  const base = {
    name: AGENT_NAME,
    version: AGENT_VERSION,
    capabilities,
    description,
    inputTypes: Object.freeze(['text']),
    outputTypes: Object.freeze(['text']),
    a2aMethods: Object.freeze([...A2A_METHOD_NAMESPACE].toSorted()),
    relationships,
  } as const;
  if (contracts === undefined) {
    return Object.freeze(base);
  }
  if (contracts.files === undefined) {
    return Object.freeze({
      ...base,
      contractsBundleSha256: contracts.bundleSha256,
    });
  }
  return Object.freeze({
    ...base,
    contractsBundleSha256: contracts.bundleSha256,
    contractsFiles: Object.freeze(contracts.files.map((entry) => Object.freeze({ ...entry }))),
  });
}

/**
 * Convenience: build a `RegisteredOrchestrationAgent` (summary + service)
 * for `hello_agent` ready to pass into `new OrchestratorEntryPoint({ agents: [...] })`.
 * @param options - Optional service / tenant overrides plus an optional
 *   `contracts` fingerprint produced by the composition root.
 * @returns The registry entry.
 * @public
 */
export function buildHelloAgentOrchestrationEntry(
  options: HelloAgentOrchestrationServiceOptions & {
    readonly contracts?: HelloAgentOrchestrationSummaryContracts;
  } = {},
): RegisteredOrchestrationAgent {
  return {
    summary: buildHelloAgentOrchestrationSummary(options.contracts),
    service: new HelloAgentOrchestrationService(options),
  };
}

/**
 * Parse the orchestrator's free-form input into a structured
 * `hello/say` request. Exposed so alternative `OrchestrationAgentService`
 * implementations such as the A2A-client variant in
 * `a2aOrchestrationService.ts` can reuse the tone/name heuristics
 * without copy-pasting them.
 * @param input - Free-form planner input.
 * @param tenantId - Tenant scoping key for the resulting request.
 * @returns A validated {@link HelloSayRequest}.
 * @public
 */
export function parseSayRequest(input: string, tenantId: string): HelloSayRequest {
  const tone = detectTone(input);
  const name = extractName(input) || 'IT World';
  return { tenantId, name, tone };
}

function detectTone(input: string): HelloTone {
  for (const [pattern, tone] of TONE_KEYWORDS) {
    if (pattern.test(input)) {
      return tone;
    }
  }
  return 'friendly';
}

function extractName(input: string): string {
  const prepMatch = /\b(?:to|for)\s+(?<name>[^.,;!?]+)/iu.exec(input);
  if (prepMatch?.groups?.['name'] !== undefined) {
    return cleanupName(prepMatch.groups['name']);
  }
  return cleanupName(input);
}

function cleanupName(raw: string): string {
  let cleaned = raw.trim();
  for (const [pattern] of TONE_KEYWORDS) {
    cleaned = cleaned.replace(pattern, '').trim();
  }
  cleaned = cleaned.replaceAll(/\b(greet|say\s+hello|hello|hi|please|the user)\b/giu, '').trim();
  cleaned = cleaned.replaceAll(/\s+/gu, ' ').trim();
  return cleaned;
}
