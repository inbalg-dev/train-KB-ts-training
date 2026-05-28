/**
 * Typed constants for the `_template` agent — the single source of truth.
 *
 * Mirrors the per-agent `constants.py` pattern from the Python pod and
 * the `hello_agent` / `echo_agent` references: every literal that
 * appears in more than one place inside this agent lives here and is
 * imported by `application.ts`, `index.ts`, and the registry. Other
 * modules MUST NOT re-type these literals.
 *
 * The `scripts/newAgent.ts` generator rewrites every `_template` /
 * `TemplateAgent` token in this file to the new agent's name when
 * copying the skeleton (e.g. `_template` → `hello_agent`,
 * `TemplateAgent` → `HelloAgent`, `_template/start` →
 * `hello-agent/start`). Search-and-replace points are intentionally
 * explicit (no dynamic string building) so the generator can do a
 * literal substitution and the result still type-checks.
 *
 * Replace the placeholder method names below (`_template/start`,
 * `_template/status`) and the AgentCard skill descriptor with values
 * that match your contracts.
 * @public
 */
import { Action } from '@policy/index.js';

/**
 * Snake-case agent identifier (matches the package folder name).
 * @public
 */
export const AGENT_NAME = '_template' as const;

/**
 * SemVer string of the agent's contract surface. The generator bumps
 * this to `0.1.0` when scaffolding a new agent.
 * @public
 */
export const AGENT_VERSION = '0.0.0' as const;

/**
 * A2A JSON-RPC method: trigger the primary capability.
 *
 * Keep methods kebab-case after the slash (e.g. `my-agent/start`,
 * never `my_agent/start`). The pod-wide controller dispatches by
 * name and the generator rewrites the `_template/` prefix to
 * `<your-agent>/`.
 * @public
 */
export const A2A_METHOD_START = '_template/start' as const;

/**
 * A2A JSON-RPC method: read a previously-completed run.
 * @public
 */
export const A2A_METHOD_STATUS = '_template/status' as const;

/**
 * Frozen set of every JSON-RPC method this agent dispatches.
 * @public
 */
export const A2A_METHOD_NAMESPACE: ReadonlySet<string> = Object.freeze(
  new Set<string>([A2A_METHOD_START, A2A_METHOD_STATUS]),
);

/**
 * OAuth scopes required by the agent's default invocation methods.
 * The pod-wide auth policy enforces these per-method.
 *
 * Per `.cursor/rules/99-banned-patterns.mdc`, agents MUST NOT type
 * scope strings as literals; reference the canonical {@link Action}
 * enum from `@policy/index.js` instead.
 * @public
 */
export const DEFAULT_SCOPES: ReadonlySet<Action> = Object.freeze(new Set<Action>([Action.AgentRead]));

/**
 * AgentCard skill descriptor advertised for this agent.
 *
 * Replace the placeholder id / name / description with values that
 * match the agent's `contracts/SKILLS.md` capability catalogue.
 * @public
 */
export const AGENT_SKILL = Object.freeze({
  id: '_template-skill',
  name: 'TemplateAgent Skill',
  description: 'Replace this with the agent skill advertised in the AgentCard.',
} as const);

/**
 * Default model profile entry the agent uses unless overridden.
 *
 * Must match an entry under `policy/auth.allowed_profiles` (see
 * `config/auth.yaml`). Override per-call via the request envelope
 * or per-deployment via `config.yaml`.
 * @public
 */
export const DEFAULT_MODEL_PROFILE = 'local_default' as const;

/**
 * Default per-step timeout the agent honours unless overridden.
 * @public
 */
export const DEFAULT_TIMEOUT_SECONDS = 30 as const;
