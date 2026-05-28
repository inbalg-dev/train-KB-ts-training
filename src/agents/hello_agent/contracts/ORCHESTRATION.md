# ORCHESTRATION — hello_agent

## A2A namespace

Scope cells reference the canonical `Action` enum from
`@policy/index.js`. Raw scope-string literals are banned inside an
agent module (see `.cursor/rules/99-banned-patterns.mdc`).

| Method         | Scope              | Purpose                                  |
| -------------- | ------------------ | ---------------------------------------- |
| `hello/say`    | `Action.AgentRead` | Run the LangGraph and return a greeting. |
| `hello/status` | `Action.AgentRead` | Read a previously-completed run by id.   |

Both methods are registered with the pod-wide JSON-RPC dispatcher in
`src/agents/index.ts::createAgentRegistry`. The agent's frozen
namespace lives in `constants.ts::A2A_METHOD_NAMESPACE` and is
registered with the pod-wide A2A extension registry at import time
via `index.ts::registerExtension(A2A_METHOD_NAMESPACE)`.

## State machine

The `hello_agent` LangGraph compiles to a 2-node, single-path graph:

```
START → plan → respond → END
```

There is no HITL pause, no retry, and no compensation transition. A
run completes in milliseconds and is recorded in the in-process run
table for `hello/status` to look up.
