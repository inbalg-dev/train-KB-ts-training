# ORCHESTRATION — echo_agent

## A2A namespace

Scope cells reference the canonical `Action` enum from
`@policy/index.js`. Raw scope-string literals are banned inside an
agent module (see `.cursor/rules/99-banned-patterns.mdc`).

| Method           | Scope              | Purpose                                              |
| ---------------- | ------------------ | ---------------------------------------------------- |
| `echo/transform` | `Action.AgentRead` | Run the LangGraph and return the transformed string. |
| `echo/status`    | `Action.AgentRead` | Read a previously-completed run by id.               |

Both methods are registered with the pod-wide JSON-RPC dispatcher in
`src/agents/index.ts::createAgentRegistry`. The agent's frozen
namespace lives in `constants.ts::A2A_METHOD_NAMESPACE` and is
registered with the pod-wide A2A extension registry at import time
via `index.ts::registerExtension(A2A_METHOD_NAMESPACE)`.

## State machine

The `echo_agent` LangGraph compiles to a 2-node, single-path graph:

```
START → receive → transform → END
```

Like `hello_agent`, runs complete synchronously in memory; there is
no HITL pause, retry, or compensation.

## Multi-agent role

`echo_agent` is intentionally designed as the consumer of upstream
agent output. The reference demo
(`scripts/runTwoAgentsViaOrchestrator.ts`) issues a plan where step 0
is `hello_agent.hello/say` and step 1 is
`echo_agent.echo/transform` with `input` containing
`{{step:0}}` — the orchestrator's substitution wires `hello_agent`'s
greeting into `echo_agent`'s input. This proves the
`share-results-between-two-agents` capability end-to-end.
