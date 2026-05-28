---
agent: 'infra_validate'
vertical: 'skills'
version: '0.1.0'
---

# SKILLS -- infra_validate

## Capability: infra-validate-lifecycle

- **Inputs**: `tenantId` (string), `input` (arbitrary string used as
  the payload to hash and validate against).
- **Outputs**: `InfraValidateAgentRun` record containing `runId`,
  `inputHash` (SHA-256), `output` (timestamped validation string),
  `auditKey` (S3 object key), `nodeTrace`, `completedAt`.
- **Preconditions**: S3 endpoint is reachable; PostgreSQL is reachable
  with the configured credentials and database.
- **Failure behavior**: Throws if the S3 PutObject or PostgreSQL
  INSERT fails. The caller receives a JSON-RPC error with the
  underlying exception detail.

## Capability: infra-validate-status

- **Inputs**: Optional `runId` (string). When omitted, returns agent
  health and the most recent execution record from PostgreSQL.
- **Outputs**: `InfraValidateStatusResult` with `agent`, `healthy`,
  and either `run` (when `runId` supplied) or `lastExecution`.
- **Preconditions**: The run repository (in-memory) or PostgreSQL is
  available.
- **Failure behavior**: Throws `Error` when the requested `runId` is
  not found.
