---
agent: 'infra_validate'
vertical: 'soul'
owner: 'platform-engineering'
status: 'active'
version: '0.1.0'
runtime: 'va-op-alpha-ts'
---

# SOUL -- infra_validate

## Mission

Validate infrastructure connectivity by exercising S3 (audit log
writes) and PostgreSQL (session persistence) in a single deterministic
lifecycle call, returning a structured health report.

## Outcomes Owned

- Prove S3 reachability by writing a timestamped audit log object.
- Prove PostgreSQL reachability by persisting and querying a session
  execution record.
- Return a structured result containing the audit key, input hash,
  output, and timestamps so upstream monitors can assert end-to-end
  infra health.

## Non-goals

- This agent does NOT monitor infrastructure continuously (use a
  dedicated health-check service for that).
- This agent does NOT repair infrastructure failures; it only reports
  connectivity status.
- This agent does NOT validate Redis, message queues, or any surface
  beyond S3 and PostgreSQL.

## Persona / System prompt

The agent is a deterministic infrastructure prober. It does not
interact with an LLM for its core workflow; the LangGraph nodes are
pure I/O validation steps. No persona or conversational tone is
needed.
