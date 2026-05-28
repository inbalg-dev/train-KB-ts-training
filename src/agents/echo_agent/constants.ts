/**
 * Typed constants for the `echo_agent` — the single source of truth.
 *
 * Mirrors the per-agent `constants.py` pattern from the Python pod
 * and the `hello_agent/constants.ts` reference: every literal that
 * appears in more than one place inside this agent lives here and is
 * imported by `application.ts`, `index.ts`, and the registry. Other
 * modules MUST NOT re-type these literals.
 *
 * Exposes `echo/transform`, `echo/status`, and the `echo-transform`
 * AgentCard skill.
 * @public
 */
import { Action } from '@policy/index.js';

/**
 * Snake-case agent identifier (matches the package folder name).
 * @public
 */
export const AGENT_NAME = 'echo_agent' as const;

/**
 * SemVer string of the agent's contract surface.
 * @public
 */
export const AGENT_VERSION = '0.1.0' as const;

/**
 * A2A JSON-RPC method: run the deterministic transform LangGraph.
 * @public
 */
export const A2A_METHOD_TRANSFORM = 'echo/transform' as const;

/**
 * A2A JSON-RPC method: read a previously-completed run.
 * @public
 */
export const A2A_METHOD_STATUS = 'echo/status' as const;

/**
 * Frozen set of every JSON-RPC method this agent dispatches.
 * @public
 */
export const A2A_METHOD_NAMESPACE: ReadonlySet<string> = Object.freeze(
  new Set<string>([A2A_METHOD_TRANSFORM, A2A_METHOD_STATUS]),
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
  id: 'echo-transform',
  name: 'Echo Transformer',
  description: 'Deterministic text transform built on a 2-node LangGraph (receive → transform).',
} as const);

/**
 * Default per-step timeout the agent honours unless overridden.
 * @public
 */
export const DEFAULT_TIMEOUT_SECONDS = 30 as const;
