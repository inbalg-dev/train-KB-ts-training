---
agent: 'infra_validate'
vertical: 'orchestration'
version: '0.1.0'
---

# ORCHESTRATION -- infra_validate

## A2A namespace

Methods registered with the pod-wide JSON-RPC dispatcher in
`src/agents/index.ts::createAgentRegistry`. The agent's frozen
namespace lives in `constants.ts::A2A_METHOD_NAMESPACE` and is
registered with the pod-wide A2A extension registry at import time
via `index.ts::registerExtension(A2A_METHOD_NAMESPACE)`.

Scope cells reference the canonical `Action` enum from
`@policy/index.js`. Raw scope-string literals are banned inside an
agent module (see `.cursor/rules/99-banned-patterns.mdc`).

| Method                  | Scope              | HITL? | Notes                                             |
| ----------------------- | ------------------ | ----- | ------------------------------------------------- |
| `infra-validate/start`  | `Action.AgentRead` | no    | Run the full infrastructure validation lifecycle. |
| `infra-validate/status` | `Action.AgentRead` | no    | Read agent health and the last execution record.  |

## State machine

The `infra_validate` LangGraph compiles to a 2-node, single-path
graph:

```
START -> validate -> persist -> END
```

- **validate**: Hashes input, computes timestamped output, writes S3
  audit log.
- **persist**: Upserts session execution record to PostgreSQL.

No HITL pause points. No branching. The graph always runs to
completion or throws.

## Allowed model profiles

- **Profile**: `local_default` (matches `policy/auth.allowed_profiles`).
- The agent does not call an LLM; the profile is unused.

## Default observability

Standard pod-wide OTel attributes. No agent-specific spans beyond
what LangGraph emits.
