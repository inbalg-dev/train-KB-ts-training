---
agent: 'infra_validate'
vertical: 'memory'
version: '0.1.0'
---

# MEMORY -- infra_validate

## Stored shapes

| Key prefix / table              | Shape                    | Owner | Retention                 |
| ------------------------------- | ------------------------ | ----- | ------------------------- |
| `infra_validate_sessions` (PG)  | `SessionExecutionRecord` | agent | Indefinite (PG table)     |
| In-memory run map               | `InfraValidateAgentRun`  | agent | Process lifetime          |
| S3 `audit-logs/infra_validate/` | Plain-text audit log     | agent | Indefinite (object store) |

## Tenant scoping

Tenant isolation is enforced at the application layer: each run
record and session includes a `tenantId` field. The PostgreSQL table
does not currently partition by tenant — all sessions share the same
table. S3 audit keys embed the session id but not the tenant.

## PII / secrets

The agent processes arbitrary input strings. No PII redaction is
applied because the agent is an infrastructure prober, not a
user-facing service. Input text is hashed (SHA-256) before storage;
the raw input appears only in the S3 audit log (truncated to 200
characters).
