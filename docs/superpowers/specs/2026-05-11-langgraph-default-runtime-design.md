# LangGraph Default Runtime Design

## Goal

Replace the placeholder deterministic runtime orchestration with a real LangGraph-backed
agent workflow that runs by default when `RuntimeOrchestrator.run()` is called.

## Context

The project already exposes the agent through Fastify, A2A/MCP registries, an agent
card, task state types, memory, and provider ports. The missing layer is the
orchestration engine: `src/orchestration/index.ts` is currently a placeholder and
`RuntimeOrchestrator` only emits start/completed events and chooses a route by string
matching.

## Architecture

LangGraph belongs behind the existing orchestration boundary, not inside the HTTP
server or controller layer. A new orchestration module will own graph state, graph
construction, node behavior, and execution results. `RuntimeOrchestrator` will delegate
to that module by default while preserving its event bus behavior.

The graph will use existing ports instead of hardcoded providers:

- `LlmProviderPort` for reasoning.
- `ToolExecutorPort` for sandboxed tool execution.
- Deterministic fallback providers for local tests and certification.

## Runtime Flow

The initial graph will use a bounded loop:

1. `prepare` creates the system prompt and initial message state.
2. `reason` calls the LLM provider and records the assistant response.
3. `act` executes a structured tool request when the assistant asks for one.
4. `observe` appends tool output back into state.
5. `finalize` returns a result when the agent completes or reaches its step budget.

The graph must terminate through explicit state, not through heuristic detection. If
the assistant emits a final response, the workflow completes. If the graph reaches the
configured step budget, it returns an `awaiting_human` completion reason.

## Public Behavior

`RuntimeOrchestrator.run()` becomes LangGraph-backed by default. The result should expose:

- `routeKind: "langgraph_workflow"` for normal graph execution.
- `tenantId` from the request.
- `finalResponse` from the graph.
- `steps` describing node execution.
- `completionReason` describing why the graph stopped.

Existing app routes and agent-card behavior remain unchanged.

## Testing

Implementation must be test-first. Unit tests should verify:

- The LangGraph workflow completes with a deterministic LLM response.
- A structured tool request invokes `ToolExecutorPort` and feeds observations back.
- Step budgets stop the graph with `awaiting_human`.
- `RuntimeOrchestrator` delegates to LangGraph by default and still emits lifecycle events.

## Out of Scope

This change does not add a production Bedrock chat adapter or replace AWS AgentCore
delegation. Those can be added later behind `LlmProviderPort` or as separate graph
nodes without changing the runtime API again.
