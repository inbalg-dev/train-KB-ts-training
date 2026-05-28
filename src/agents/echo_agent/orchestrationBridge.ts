/**
 * Orchestration bridge for `echo_agent`.
 *
 * Adapts the protocol-neutral {@link EchoAgentService} surface to the
 * pod-wide {@link OrchestrationAgentService} protocol consumed by the
 * LangGraph orchestrator. Lives inside the agent (not the
 * orchestration platform) so the dependency direction
 * `agent -> platform` is preserved.
 *
 * The orchestrator's free-form `input` is parsed defensively:
 *
 * - If the input is a JSON object with `{ text, mode }`, those values
 *   are honoured directly. (Useful when upstream plan steps emit
 *   structured data.)
 * - Otherwise the whole input string is treated as `text` and the
 *   `mode` defaults to `upper`. Mode keywords (`upper`, `reverse`,
 *   `shout`) detected anywhere in the input override the default.
 * @public
 */
import type {
  OrchestrationAgentContractFileReference,
  OrchestrationAgentService,
  OrchestrationAgentSummary,
  RegisteredOrchestrationAgent,
} from '@orchestration/index.js';

import { EchoAgentService } from './application.js';
import type { EchoMode, EchoTransformRequest } from './application.js';
import { AGENT_NAME, AGENT_SKILL, AGENT_VERSION, A2A_METHOD_NAMESPACE, DEFAULT_SCOPES } from './constants.js';

const MODE_KEYWORDS: ReadonlyMap<RegExp, EchoMode> = new Map([
  [/\b(shout|yell|scream)\b/iu, 'shout'],
  [/\b(reverse|backwards|reversed)\b/iu, 'reverse'],
  [/\b(upper|uppercase|caps|capitals)\b/iu, 'upper'],
]);

/**
 * Construction options for {@link EchoAgentOrchestrationService}.
 * @public
 */
export interface EchoAgentOrchestrationServiceOptions {
  readonly service?: EchoAgentService;
  readonly tenantId?: string;
}

/**
 * Adapt the rich {@link EchoAgentService} to the orchestrator's narrow
 * `execute(input) -> string` protocol.
 * @public
 */
export class EchoAgentOrchestrationService implements OrchestrationAgentService {
  readonly #service: EchoAgentService;
  readonly #tenantId: string;

  /**
   * Construct the bridge.
   * @param options - Optional service / tenant overrides.
   */
  public constructor(options: EchoAgentOrchestrationServiceOptions = {}) {
    this.#service = options.service ?? new EchoAgentService();
    this.#tenantId = options.tenantId ?? 'tenant-a';
  }

  /**
   * Parse `input`, dispatch through `EchoAgentService.transform`, and
   * return the transformed text.
   * @param input - Free-form planner input.
   * @returns The transformed text.
   */
  public async execute(input: string): Promise<string> {
    const request = parseTransformRequest(input, this.#tenantId);
    const run = await this.#service.transform(request);
    return run.output;
  }
}

/**
 * Optional contracts fingerprint the composition root threads onto
 * the `echo_agent` orchestration summary so planner-facing context
 * and the wire-level AgentCard report the same bundle hash.
 * Supplying `derived` additionally overrides the summary's
 * `capabilities`, `description`, and `relationships` with values
 * extracted from the per-agent markdown contracts (`SKILLS.md`,
 * `SOUL.md`, `ORCHESTRATION.md`), matching the Python pod's
 * planner-context derivation. When omitted, the summary falls back
 * to `constants.ts` literals.
 * @public
 */
export interface EchoAgentOrchestrationSummaryContracts {
  readonly bundleSha256: string;
  readonly files?: readonly OrchestrationAgentContractFileReference[];
  readonly derived?: {
    readonly capabilities: readonly string[];
    readonly description: string;
    readonly relationships: readonly string[];
  };
}

/**
 * Build the {@link OrchestrationAgentSummary} for `echo_agent`.
 * @param contracts - Optional content-addressed contracts reference
 *   loaded from `src/agents/echo_agent/contracts/` by the composition
 *   root. When provided, the resulting summary carries
 *   `contractsBundleSha256` (and `contractsFiles`) so the orchestrator's
 *   planner context can cite the exact contract bundle this agent is
 *   pinned to.
 * @returns A frozen summary suitable for `OrchestrationAgentRegistry.register`.
 * @public
 */
export function buildEchoAgentOrchestrationSummary(
  contracts?: EchoAgentOrchestrationSummaryContracts,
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
 * for `echo_agent`, ready to pass into
 * `new OrchestratorEntryPoint({ agents: [...] })`.
 * @param options - Optional service / tenant overrides plus an optional
 *   `contracts` fingerprint produced by the composition root.
 * @returns The registry entry.
 * @public
 */
export function buildEchoAgentOrchestrationEntry(
  options: EchoAgentOrchestrationServiceOptions & {
    readonly contracts?: EchoAgentOrchestrationSummaryContracts;
  } = {},
): RegisteredOrchestrationAgent {
  return {
    summary: buildEchoAgentOrchestrationSummary(options.contracts),
    service: new EchoAgentOrchestrationService(options),
  };
}

/**
 * Parse the orchestrator's free-form input into a structured
 * `echo/transform` request.
 * @param input - Free-form planner input (may be a JSON object or
 *   plain text).
 * @param tenantId - Tenant scoping key for the resulting request.
 * @returns A validated {@link EchoTransformRequest}.
 * @public
 */
export function parseTransformRequest(input: string, tenantId: string): EchoTransformRequest {
  const structured = tryParseStructured(input);
  if (structured !== undefined) {
    return {
      tenantId,
      text: structured.text,
      mode: structured.mode ?? detectMode(structured.text) ?? 'upper',
    };
  }
  const mode = detectMode(input) ?? 'upper';
  const text = stripModeKeywords(input);
  return {
    tenantId,
    text: text.length > 0 ? text : input,
    mode,
  };
}

function tryParseStructured(input: string): { readonly text: string; readonly mode?: EchoMode } | undefined {
  const trimmed = input.trim();
  if (!trimmed.startsWith('{')) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed === null || typeof parsed !== 'object') {
      return undefined;
    }
    const candidate = parsed as { readonly text?: unknown; readonly mode?: unknown };
    if (typeof candidate.text !== 'string' || candidate.text.length === 0) {
      return undefined;
    }
    const mode = typeof candidate.mode === 'string' ? validateMode(candidate.mode) : undefined;
    return mode === undefined ? { text: candidate.text } : { text: candidate.text, mode };
  } catch {
    return undefined;
  }
}

function detectMode(input: string): EchoMode | undefined {
  for (const [pattern, mode] of MODE_KEYWORDS) {
    if (pattern.test(input)) {
      return mode;
    }
  }
  return undefined;
}

function stripModeKeywords(input: string): string {
  let cleaned = input;
  for (const [pattern] of MODE_KEYWORDS) {
    cleaned = cleaned.replace(pattern, '');
  }
  cleaned = cleaned.replaceAll(/\b(transform|echo|please)\b/giu, '');
  return cleaned.replaceAll(/\s+/gu, ' ').trim();
}

function validateMode(value: string): EchoMode | undefined {
  if (value === 'upper' || value === 'reverse' || value === 'shout') {
    return value;
  }
  return undefined;
}
