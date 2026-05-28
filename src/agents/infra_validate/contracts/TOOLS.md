---
agent: 'infra_validate'
vertical: 'tools'
version: '0.1.0'
---

# TOOLS -- infra_validate

## Tool: s3-audit-log

- **Module**: `@/agents/infra_validate/tools/s3AuditTool`
- **Adapter class**: `S3AuditTool` (re-exported from `tools/index.ts`).
- **Side effects**: Writes a plain-text audit log file to an
  S3-compatible object store (SeaweedFS / MinIO / AWS S3) via
  `PutObjectCommand`.
- **Sandboxing**: Network-level — the S3 endpoint is configured via
  environment variable `SEAWEEDFS_S3_ENDPOINT` with a fallback to the
  constant `S3_ENDPOINT`. The bucket is fixed to `S3_BUCKET`.
- **Required scopes**: `Action.AgentRead` (from `DEFAULT_SCOPES`).
- **Failure behavior**: Throws on non-2xx response from S3. No retry
  logic; callers surface the error as a JSON-RPC failure.

## Tool: postgres-session

- **Module**: `@/agents/infra_validate/tools/postgresSessionTool`
- **Adapter class**: `PostgresSessionTool` (re-exported from
  `tools/index.ts`).
- **Side effects**: Creates a table (`infra_validate_sessions`) if it
  does not exist; inserts/upserts session execution records;
  queries the most recent execution.
- **Sandboxing**: Connection-level — host, port, database, user,
  password are configured via environment variables (`PG_HOST`,
  `PG_PORT`, `PG_DATABASE`, `PG_USER`, `PG_PASSWORD`) with fallbacks
  to constants. Uses `pg.Pool` with `max: 5` connections.
- **Required scopes**: `Action.AgentRead` (from `DEFAULT_SCOPES`).
- **Failure behavior**: Throws on connection failure or SQL error.
  The pool is not retried automatically; callers surface the error
  as a JSON-RPC failure.
