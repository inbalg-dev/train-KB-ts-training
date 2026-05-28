/**
 * Typed constants for the `infra_validate` agent — the single source of truth.
 *
 * Every literal that appears in more than one place inside this agent
 * lives here and is imported by `application.ts`, `tools/`, `index.ts`,
 * and the registry. Other modules MUST NOT re-type these literals.
 * @public
 */
import { Action } from '@policy/index.js';

/**
 * Snake-case agent identifier (matches the package folder name).
 * @public
 */
export const AGENT_NAME = 'infra_validate' as const;

/**
 * SemVer string of the agent's contract surface.
 * @public
 */
export const AGENT_VERSION = '0.1.0' as const;

// ---- A2A method namespace --------------------------------------------------

/**
 * A2A JSON-RPC method: run the full infrastructure validation lifecycle.
 * @public
 */
export const A2A_METHOD_START = 'infra-validate/start' as const;

/**
 * A2A JSON-RPC method: read agent health and the last execution.
 * @public
 */
export const A2A_METHOD_STATUS = 'infra-validate/status' as const;

/**
 * Frozen set of every JSON-RPC method this agent dispatches.
 * @public
 */
export const A2A_METHOD_NAMESPACE: ReadonlySet<string> = Object.freeze(
  new Set<string>([A2A_METHOD_START, A2A_METHOD_STATUS]),
);

// ---- Authorization ---------------------------------------------------------

/**
 * OAuth scopes required by the agent's default invocation methods.
 *
 * Per `.cursor/rules/99-banned-patterns.mdc`, agents reference the
 * canonical {@link Action} enum from `@policy/index.js` instead of
 * raw scope strings.
 * @public
 */
export const DEFAULT_SCOPES: ReadonlySet<Action> = Object.freeze(new Set<Action>([Action.AgentRead]));

// ---- AgentCard skill -------------------------------------------------------

/**
 * AgentCard skill descriptor advertised for this agent.
 * @public
 */
export const AGENT_SKILL = Object.freeze({
  id: 'infra-validate-lifecycle',
  name: 'Infra Validate Lifecycle',
  description:
    'Validates infrastructure connectivity by exercising S3 (audit log) and PostgreSQL (session persistence) in a single lifecycle call.',
} as const);

// ---- S3 / audit-log defaults -----------------------------------------------

/**
 * S3-compatible endpoint for the artifact/audit store.
 * @public
 */
export const S3_ENDPOINT = 'http://artifact-store:8333' as const;

/**
 * S3 bucket used for audit log storage.
 * @public
 */
export const S3_BUCKET = 'va-op-alpha-artifacts' as const;

/**
 * Key prefix for audit log objects written by this agent.
 * @public
 */
export const AUDIT_LOG_PREFIX = 'audit-logs/infra_validate' as const;

// ---- PostgreSQL defaults ---------------------------------------------------

/** @public */
export const PG_HOST = 'vector-db' as const;
/** @public */
export const PG_PORT = 5432 as const;
/** @public */
export const PG_DATABASE = 'va_op_alpha_ts' as const;
/** @public */
export const PG_USER = 'va_op_alpha_ts' as const;
/** @public */
export const PG_PASSWORD = 'va_op_alpha_ts' as const;

/**
 * Table name for infra_validate session records.
 * @public
 */
export const SESSION_TABLE = 'infra_validate_sessions' as const;

// ---- Runtime defaults ------------------------------------------------------

/**
 * Default model profile entry the agent uses unless overridden.
 * @public
 */
export const DEFAULT_MODEL_PROFILE = 'local_default' as const;

/**
 * Default per-step timeout the agent honours unless overridden.
 * @public
 */
export const DEFAULT_TIMEOUT_SECONDS = 30 as const;
