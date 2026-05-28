/**
 * `infra_validate` agent tools barrel — external-surface adapters.
 *
 * Re-exports the S3 audit-log writer and PostgreSQL session persistence
 * tool. Each tool lives in its own module (one module per surface).
 * @public
 */
export { S3AuditTool } from './s3AuditTool.js';
export type { S3AuditToolOptions } from './s3AuditTool.js';
export { PostgresSessionTool } from './postgresSessionTool.js';
export type { PostgresSessionToolOptions, SessionExecutionRecord } from './postgresSessionTool.js';

/**
 * Frozen list of tool identifiers this agent owns.
 * @public
 */
export const INFRA_VALIDATE_AGENT_TOOL_NAMES: readonly string[] = Object.freeze(['s3-audit-log', 'postgres-session']);
