---
agent: '_template'
vertical: 'orchestration'
version: '0.0.1'
---

# ORCHESTRATION — \_template

> The agent's wire surface and the workflow / state machine that
> drives it. This file is the source of truth the AgentCard
> generator reads — keep it in sync with `constants.ts` and
> `src/agents/index.ts::createAgentRegistry`.

## A2A namespace

Methods registered with the pod-wide JSON-RPC dispatcher in
`src/agents/index.ts::createAgentRegistry`. The agent's frozen
namespace lives in `constants.ts::A2A_METHOD_NAMESPACE` and is
registered with the pod-wide A2A extension registry at import time
via `index.ts::registerExtension(A2A_METHOD_NAMESPACE)`.

Scope cells reference the canonical `Action` enum from
`@policy/index.js`. Raw scope-string literals are banned inside an
agent module (see `.cursor/rules/99-banned-patterns.mdc`).

| Method             | Scope              | HITL? | Notes                                    |
| ------------------ | ------------------ | ----- | ---------------------------------------- |
| `_template/start`  | `Action.AgentRead` | no    | Run the LangGraph and return the result. |
| `_template/status` | `Action.AgentRead` | no    | Read a previously-completed run by id.   |

## State machine

The `_template` LangGraph compiles to a 2-node, single-path graph:

```
START → plan → respond → END
```

Replace this section with the real states the agent emits, the HITL
pause points, and the HOTL-observed transitions.

## Allowed model profiles

- Profile: `local_default` (matches `policy/auth.allowed_profiles`).

## Default observability

Which OTel attributes the agent emits beyond the pod-wide defaults
(see `runtime/tracing`).
