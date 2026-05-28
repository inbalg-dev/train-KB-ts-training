---
agent: '_template'
vertical: 'memory'
version: '0.0.1'
---

# MEMORY — \_template

> What the agent remembers, where it lives, and how it expires. The
> pod-wide primitives are in `src/memory/`; this file declares the
> agent-specific schema and policy.

## Stored shapes

| Key prefix                 | Shape (Zod / interface) | Owner | Retention              |
| -------------------------- | ----------------------- | ----- | ---------------------- |
| `_template:session:<sid>`  | …                       | agent | 24h                    |
| `_template:artifact:<aid>` | …                       | agent | until task `completed` |

## Tenant scoping

How tenant isolation is enforced (key prefix, store, query filter).

## PII / secrets

What the agent MUST NOT store. How redaction is enforced (which
`policy/guardrails` rules fire, which `manners` refusal applies).
