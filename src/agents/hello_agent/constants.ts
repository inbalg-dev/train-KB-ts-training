/**
 * Typed constants for the `hello_agent` — the single source of truth.
 *
 * Mirrors the per-agent `constants.py` pattern from the Python pod:
 * every literal that appears in more than one place inside this agent
 * lives here and is imported by `application.ts`, `index.ts`, and the
 * registry. Other modules MUST NOT re-type these literals.
 *
 * Exposes `hello/say`, `hello/status`, and the `hello-greet` AgentCard
 * skill.
 * @public
 */
import { Action } from '@policy/index.js';

/**
 * Snake-case agent identifier (matches the package folder name).
 * @public
 */
export const AGENT_NAME = 'hello_agent' as const;

/**
 * SemVer string of the agent's contract surface.
 * @public
 */
export const AGENT_VERSION = '0.1.0' as const;

/**
 * A2A JSON-RPC method: trigger the LangGraph greeter.
 * @public
 */
export const A2A_METHOD_SAY = 'hello/say' as const;

/**
 * A2A JSON-RPC method: read a previously-completed run.
 * @public
 */
export const A2A_METHOD_STATUS = 'hello/status' as const;

/**
 * Frozen set of every JSON-RPC method this agent dispatches.
 * @public
 */
export const A2A_METHOD_NAMESPACE: ReadonlySet<string> = Object.freeze(
  new Set<string>([A2A_METHOD_SAY, A2A_METHOD_STATUS]),
);

/**
 * OAuth scopes required by the agent's default invocation methods.
 *
 * Per `.cursor/rules/99-banned-patterns.mdc`, agents reference the
 * canonical {@link Action} enum from `@policy/index.js` instead of
 * raw scope strings.
 * @public
 */
export const DEFAULT_SCOPES: ReadonlySet<Action> = Object.freeze(new Set<Action>([Action.AgentRead]));

/**
 * AgentCard skill descriptor advertised for this agent.
 * @public
 */
export const AGENT_SKILL = Object.freeze({
  id: 'hello-greet',
  name: 'Hello Greeter',
  description: 'Deterministic greeter built on a 2-node LangGraph (plan → respond).',
} as const);

/**
 * Default model forwarded to the `LlmProviderPort` when `LlmRequest.model`
 * is not set by the caller. Resolved at runtime from the pod's
 * `config/models.yaml` via the provider factory — this constant is the
 * agent-level fallback.
 * @public
 */
export const DEFAULT_MODEL_PROFILE = 'claude-3-sonnet' as const;

/**
 * Default per-step timeout the agent honours unless overridden.
 * @public
 */
export const DEFAULT_TIMEOUT_SECONDS = 30 as const;

/**
 * System prompt sent to the LLM when generating greetings.
 * @public
 */
export const HELLO_SYSTEM_PROMPT =
  'You are a friendly greeting assistant. ' +
  'Given a name and a tone, produce a short greeting (one sentence). ' +
  'Respond with ONLY the greeting text, no quotes, no explanation.\n\n' +
  'Tones:\n' +
  '- friendly: warm and casual\n' +
  '- formal: professional and respectful\n' +
  '- enthusiastic: excited with energy';
