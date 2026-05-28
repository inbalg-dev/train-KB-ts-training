---
agent: 'infra_validate'
vertical: 'evaluation'
version: '0.1.0'
---

# EVALUATION -- infra_validate

## Scenarios

| Scenario id                        | Inputs                             | Expected outcome                          | Pass criteria                          |
| ---------------------------------- | ---------------------------------- | ----------------------------------------- | -------------------------------------- |
| `infra_validate_smoke`             | `{ input: "certification-input" }` | Completed run with 2-node trace           | `nodeTrace == ['validate', 'persist']` |
| `infra_validate_audit_written`     | Any valid input                    | S3 audit log key returned in `auditKey`   | `auditKey` contains `infra_validate`   |
| `infra_validate_session_persisted` | Any valid input                    | Session persisted to PostgreSQL           | `postgresSession.sessions.length > 0`  |
| `infra_validate_status_healthy`    | Status request after a run         | Agent reports healthy with last execution | `status.healthy == true`               |
| `infra_validate_status_by_run_id`  | Status request with `runId`        | Returns the specific run                  | `status.run.runId == run.runId`        |

## Manners checks

Not applicable (machine-to-machine agent).

## Parity gates

Parity with the Python `infra_validate` agent: both agents must
produce equivalent structured results for the same input, excluding
timestamps and run ids.
