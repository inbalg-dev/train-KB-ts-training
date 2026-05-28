# TS-CAP-P0 — Enterprise Agent Capability Sweep

> **Authoritative status.** Generated **2026-05-10** from
> `/Users/itayn/.cursor/plans/ts_clean-code_p0_issues_61a405e3.plan.md` §13 (full §4-template bodies)
> and the six parallel Perplexity deep-research sessions cited in §10 of that plan.
>
> **What this is.** One `##` heading per GitHub issue. Each section is parsed verbatim by
> [`scripts/seedTsCleanCodeTickets.ts`](../../scripts/seedTsCleanCodeTickets.ts) — heading becomes
> the issue title, the front-matter blockquote line carries labels + milestone, the rest of the
> section becomes the issue body.
>
> **Companion doc.** [`docs/architecture/ts-clean-code-p0-tickets.md`](./ts-clean-code-p0-tickets.md)
> holds the 22 hygiene issues (`TS-P0-01..22`). Both docs feed the same seeder.
>
> **Tracking epic.** `TS-EPIC-01` — *Enterprise Agentic TypeScript Starter Kit — P0 sweep
> (Hygiene + Capability)*.

---

## Table of Contents

- [Orchestration & model abstraction](#orchestration--model-abstraction)
  - [TS-CAP-P0-01](#ts-cap-p0-01-adopt-vercel-ai-sdk-v5-as-the-canonical-model-gateway)
  - [TS-CAP-P0-02](#ts-cap-p0-02-langgraphjs-for-explicit-state-graph-orchestration)
  - [TS-CAP-P0-03](#ts-cap-p0-03-optional-temporal-sdk-adapter-for-durable-execution)
- [Reasoning & planning patterns](#reasoning--planning-patterns)
  - [TS-CAP-P0-04](#ts-cap-p0-04-pluggable-reasoning-strategies)
  - [TS-CAP-P0-05](#ts-cap-p0-05-reflection--self-critique--verification-loop)
- [Evaluation, tracing & observability](#evaluation-tracing--observability)
  - [TS-CAP-P0-06](#ts-cap-p0-06-opentelemetry-genai-semantic-conventions)
  - [TS-CAP-P0-07](#ts-cap-p0-07-langsmith--langfuse--braintrust-trace-export)
  - [TS-CAP-P0-08](#ts-cap-p0-08-three-minimum-eval-suites-in-testseval)
- [Memory & retrieval](#memory--retrieval)
  - [TS-CAP-P0-09](#ts-cap-p0-09-four-tier-memory-architecture)
  - [TS-CAP-P0-10](#ts-cap-p0-10-hybrid-retrieval--caching)
- [Code-fix & RCA capability stack](#code-fix--rca-capability-stack)
  - [TS-CAP-P0-11](#ts-cap-p0-11-ast--repo-manipulation-foundation)
  - [TS-CAP-P0-12](#ts-cap-p0-12-sandboxed-patch-execution)
  - [TS-CAP-P0-13](#ts-cap-p0-13-swe-bench-lite-local-eval-target)
- [Safety & guardrails](#safety--guardrails)
  - [TS-CAP-P0-14](#ts-cap-p0-14-prompt-injection-defense-layer-multi-adapter-fail-closed)
  - [TS-CAP-P0-15](#ts-cap-p0-15-policy-engine-for-tool-authorization-opa--cedar)
  - [TS-CAP-P0-16](#ts-cap-p0-16-tamper-evident-audit-logs-sigstore--hash-chain)
- [Protocol completeness](#protocol-completeness)
  - [TS-CAP-P0-17](#ts-cap-p0-17-mcp-2025-06-18-server-full-spec)
  - [TS-CAP-P0-18](#ts-cap-p0-18-a2a-v05-server-with-signed-agent-cards)
- [Developer experience & SDK](#developer-experience--sdk)
  - [TS-CAP-P0-19](#ts-cap-p0-19-openapi-31-emitter-from-zod-schemas)
  - [TS-CAP-P0-20](#ts-cap-p0-20-type-safe-sdk-client-generation-from-openapi)

---

## Orchestration & model abstraction

## [TS-CAP-P0-01] Adopt Vercel AI SDK v5 as the canonical model gateway

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:runtime` + `area:adapters` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 1.

### Why

Hexagonal architecture mandates "vendors behind ports". Deep research session 1: Vercel AI SDK v5 (`@ai-sdk/*`, BSD-3-Clause / Apache-2.0, ~120 KB gz per provider) is the most provider-neutral TS model layer with first-class Zod structured output, streaming, and tool calling. Existing direct AWS Bedrock SDK usage couples `runtime/` to one cloud and prevents Anthropic / OpenAI / on-prem switches without code changes.

### What (current state)

- `src/runtime/agentcoreApp.ts:108-111` calls `client.send(new InvokeAgentCommand(...))` against `@aws-sdk/client-bedrock-agent-runtime`, returning `unknown` (also flagged by `TS-P0-09`).
- No `ModelGatewayPort` in `src/ports/`. `src/ports/llmProvider.port.ts` exists but is single-method and does not cover structured output / streaming / tool calls.
- Application code in `src/application/` imports the AWS SDK transitively via `agentcoreApp.ts`.

### How

1. Add deps: `npm i -E @ai-sdk/core@^5 @ai-sdk/anthropic@^2 @ai-sdk/openai@^2 @ai-sdk/amazon-bedrock@^2`.
2. Author `src/ports/modelGateway.port.ts`:
   ```ts
   import type { ZodType } from 'zod';
   import type { Result } from '../utils/result.js';

   export interface ModelGatewayPort {
     generateText(input: GenerateTextInput, signal?: AbortSignal): Promise<Result<GenerateTextOutput, ModelGatewayError>>;
     generateObject<T>(input: GenerateObjectInput<T>, signal?: AbortSignal): Promise<Result<T, ModelGatewayError>>;
     streamText(input: StreamTextInput, signal?: AbortSignal): AsyncIterable<TextChunk>;
     streamObject<T>(input: StreamObjectInput<T>, signal?: AbortSignal): AsyncIterable<ObjectChunk<T>>;
   }
   ```
3. Build adapter folders under the modular folder contract: `src/adapters/modelGateway/{anthropicVercelAi,openaiVercelAi,bedrockVercelAi}/{Name.ts,Name.types.ts,Name.zod.ts,Name.spec.ts,index.ts}`.
4. Move existing `agentcoreApp.ts` Bedrock invocation logic into `bedrockVercelAi.ts` adapter; keep `agentcoreApp.ts` only as the runtime boot wiring.
5. Update DI in `src/runtime/index.ts createRuntimeApp` to inject the chosen gateway from `runtimeConfig.modelProvider: 'anthropic' | 'openai' | 'bedrock'` (config from `TS-P0-06`).
6. All structured outputs pass a Zod schema; `generateObject<T>` returns `Result<T, ModelGatewayError>` (depends on `TS-P0-04`).

### Coding standards

`import type` only for types; named interfaces in `*.types.ts`; TSDoc on every public symbol; no `any`; method signatures end with optional `signal?: AbortSignal` (depends on `TS-P0-10`); errors flow through `Result`, not throw.

### Strict mechanical acceptance

- [ ] `npm run typecheck` exits 0.
- [ ] `npm run lint -- --max-warnings=0` exits 0.
- [ ] `npm run boundaries` exits 0 — adapter files cannot be imported from `src/application/` or `src/domain/`.
- [ ] `tests/contract/ports/modelGateway.shape.test.ts` (new) passes — `expectTypeOf<ModelGatewayPort>` shape matches the documented interface.
- [ ] `tests/contract/adapters/modelGateway.contract.test.ts` (new) runs one common contract suite against all three adapters using a stub LLM provider.
- [ ] `etc/api-report.md` updated with `ModelGatewayPort` exported.

### Definition of done

- [ ] PR titled `feat(runtime): adopt Vercel AI SDK v5 as canonical model gateway (closes TS-CAP-P0-01)`.
- [ ] All gates green on `main`.
- [ ] New ADR `docs/adr/ADR-NNN-vercel-ai-sdk-as-canonical-model-gateway.md`.
- [ ] `src/ports/index.ts` re-exports the port; `src/adapters/index.ts` re-exports the three adapters.
- [ ] No file under `src/{application,domain}/` imports from `@aws-sdk/*` or `@ai-sdk/*` directly.

### Out of scope

Adding a fourth provider (Vertex, Mistral, Together); local-Llama support; per-tenant provider routing.

---

## [TS-CAP-P0-02] LangGraph.js for explicit state-graph orchestration

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:orchestration` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 1.

### Why

Multi-step agent workflows (RCA, code-fix, change request, verification) are best modeled as explicit state graphs with checkpointing for human-in-the-loop and replay. Deep research §10.1: `@langchain/langgraph` (Apache-2.0) is the only TS framework with mature state-graph orchestration plus plug-in checkpointers.

### What (current state)

- `src/orchestration/index.ts` exists but is a near-empty barrel.
- RCA + code-fix workflows are implicit chains of `await` calls inside `RcaCodefixService`; no checkpointing, no replay, no HITL gate.
- `LocalSqliteMemoryAdapter` from `src/memory/index.ts` is a perfect fit for a SQLite checkpointer but is unused for graph state.

### How

1. Add deps: `npm i -E @langchain/langgraph@^0.2 @langchain/core@^0.3 @langchain/langgraph-checkpoint-sqlite@^0.1`.
2. Author the modular folder `src/orchestration/graph/{Graph.ts, Graph.types.ts, Graph.constants.ts, Graph.spec.ts, index.ts}` with a `WorkflowOrchestratorPort` (`src/ports/workflowOrchestrator.port.ts`) abstracting `start`, `resume`, `interrupt`, `getCheckpoint`.
3. Implement `LangGraphOrchestratorAdapter` that constructs a `StateGraph<AgentState>` with nodes `analyze → plan → act → verify → reflect`, configurable per workflow.
4. Wire `LocalSqliteMemoryAdapter` as the checkpointer via `SqliteSaver` from `@langchain/langgraph-checkpoint-sqlite`.
5. Refactor `RcaCodefixService.start` to invoke the graph through the port; preserve the public method signatures.
6. HITL gate `approvePr` becomes a graph `interrupt` node that resumes only after `RcaCodefixService.approvePr` is called.

### Coding standards

Graph nodes are pure functions of `(state) => Partial<state>`; no side-effect imports inside graph definition; TSDoc + `@example` on every node; state schema in `Graph.zod.ts`.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/ports/workflowOrchestrator.shape.test.ts` (new) passes.
- [ ] `tests/integration/orchestration/rcaCodefix.graph.integration.test.ts` (new) drives a full happy-path RCA→codefix→approve cycle through the graph and asserts each checkpoint via SQLite.
- [ ] Replay test: kill the run mid-graph, reload from checkpoint, assert deterministic resumption.

### Definition of done

- [ ] PR titled `feat(orchestration): adopt LangGraph.js with SQLite checkpointing (closes TS-CAP-P0-02)`.
- [ ] All gates green.
- [ ] New ADR `ADR-NNN-langgraph-state-graph-orchestration.md`.

### Out of scope

Postgres/Redis checkpointers (TS-CAP-P0-09 introduces them as alternative `WorkingMemoryPort` adapters); graph visualization UI; multi-agent supervisor patterns (separate issue).

---

## [TS-CAP-P0-03] Optional Temporal SDK adapter for durable execution

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:runtime` + `area:orchestration` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 1.

### Why

Long-running agent workflows (RCA, code-fix patch validation, multi-step approvals) require durable execution: deterministic replay, namespace-per-tenant isolation, deterministic cancellation, and OTEL out-of-the-box. Deep research §10.1: `@temporalio/*` (Apache-2.0) is the only TS framework providing all four.

### What (current state)

- All workflows run in-process; a Lambda timeout / pod restart loses state.
- No tenancy isolation at the orchestration plane (only at memory and policy layers).
- AbortSignal-based cancellation is best-effort (TS-P0-10) — Temporal provides deterministic cancellation.

### How

1. Add deps (optional): `npm i -E @temporalio/client@^1.11 @temporalio/worker@^1.11 @temporalio/workflow@^1.11 @temporalio/activity@^1.11`.
2. Define `TemporalOrchestratorAdapter` as an alternative `WorkflowOrchestratorPort` adapter (sister to `LangGraphOrchestratorAdapter` from `TS-CAP-P0-02`).
3. Author `src/orchestration/temporal/{workflows,activities,client}/`. The `agenticWorkflow(input: AgenticWorkflowInput): Promise<AgenticWorkflowOutput>` signature carries `tenantId`; workflows live in `workflows/agenticWorkflow.ts`; activities (`invokeModel`, `invokeTool`, `validatePatch`) live in `activities/`.
4. Tenancy: one Temporal `namespace` per tenant; worker boot reads `runtimeConfig.tenantId` and registers the namespace.
5. Make the orchestrator pluggable via `runtimeConfig.orchestrator: 'inline' | 'langgraph' | 'temporal'`. Default = `langgraph`. `temporal` is opt-in per tenant.
6. Wire `@opentelemetry/api` (already a dep) so Temporal-emitted spans nest into the same trace context as TS-CAP-P0-06.

### Coding standards

Activities are deterministic and idempotent (idempotency keys via TS-P0-18); workflows pure (no I/O); strict separation between workflow file (no node `fs`/network imports) and activity file.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/integration/orchestration/temporal.integration.test.ts` (new) spins up a Temporal dev server (via `@temporalio/testing.TestWorkflowEnvironment`) and asserts workflow replay determinism.
- [ ] Cancellation test: send `signal.abort()` after 100 ms, assert workflow finishes in cancelled state with cleanup activity ran.

### Definition of done

- [ ] PR titled `feat(orchestration): optional Temporal SDK adapter (closes TS-CAP-P0-03)`.
- [ ] All gates green.
- [ ] New ADR `ADR-NNN-temporal-durable-execution-adapter.md`.
- [ ] `docs/runbooks/temporal-self-hosted.md` (operator guide).

### Out of scope

Productionizing the Temporal cluster (operator concern); Inngest / Trigger.dev alternative adapters (separate issues if demanded).

---

## Reasoning & planning patterns

## [TS-CAP-P0-04] Pluggable reasoning strategies

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:application` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 1.

### Why

Different agent tasks benefit from different reasoning patterns: ReAct (think-act-observe) for tool-heavy tasks, Plan-and-Execute for multi-step work, Tree-of-Thoughts for combinatorial search, Self-Consistency for high-stakes decisions. The kit must let runtime config select the strategy without rewriting application code.

### What (current state)

- No `ReasoningStrategyPort`, `PlannerPort`, or `ExecutorPort` exists.
- Reasoning shapes are baked into individual application services as ad-hoc loops.

### How

1. Author the three ports under `src/ports/`:
   - `reasoningStrategy.port.ts` — `runStep(state: ReasoningState, signal?: AbortSignal): Promise<Result<ReasoningStep, ReasoningError>>`.
   - `planner.port.ts` — `plan(input: PlanInput, signal?: AbortSignal): Promise<Result<Plan, PlannerError>>`.
   - `executor.port.ts` — `execute(plan: Plan, signal?: AbortSignal): AsyncIterable<ExecutionEvent>`.
2. Build adapters under `src/application/reasoning/{react,planAndExecute,treeOfThoughts,selfConsistency}/`. Each is a strategy adapter consuming `ModelGatewayPort` from `TS-CAP-P0-01`.
3. Strategy chosen at runtime via `runtimeConfig.reasoningStrategy: 'react' | 'planExecute' | 'tot' | 'selfConsistency'` (defaults to `react`).
4. Each strategy emits structured trace events that flow into the OTEL spans defined by `TS-CAP-P0-06`.

### Coding standards

Strategies are stateless; state lives in the orchestrator graph (TS-CAP-P0-02) or Temporal workflow (TS-CAP-P0-03); strategies never throw — return `Result`; ports cite the canonical paper / blog source in TSDoc.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/ports/reasoningStrategy.shape.test.ts` (new) passes.
- [ ] `tests/unit/application/reasoning/*.test.ts` — one suite per strategy with stubbed `ModelGatewayPort`, assert step trajectory under canned model outputs.
- [ ] Strategy switch test: same input, different strategy, asserts both paths produce a valid `ReasoningStep` sequence.

### Definition of done

- [ ] PR titled `feat(application): pluggable reasoning strategies (closes TS-CAP-P0-04)`.
- [ ] New ADR `ADR-NNN-reasoning-strategies.md` summarizing the four patterns + when to pick each.

### Out of scope

Self-modifying / self-improving strategies (a separate `selfImprovement/` track); cost-based strategy auto-selection.

---

## [TS-CAP-P0-05] Reflection / self-critique / verification loop

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:application` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Sessions 1 + 3.

### Why

Code-fix and RCA workflows MUST verify their own outputs before applying patches. Deep research §10.5 + safety guidance: agents that do not self-critique have ~30% higher false-positive patch rates and weaker SWE-Bench performance. A first-class reflection loop is non-negotiable for an enterprise agent kit.

### What (current state)

- No `ReflectionPort`, `CriticPort`, or `VerifierPort`.
- `RcaCodefixService.validateRcaGeneratedPatch` (`src/application/index.ts`) does some validation but no explicit reflection / critique step before validation.

### How

1. Author `src/ports/reflection.port.ts`, `src/ports/critic.port.ts`, `src/ports/verifier.port.ts`.
2. Adapters under `src/application/reasoning/reflection/`:
   - `LlmReflectorAdapter` — uses `ModelGatewayPort.generateObject` with a Zod-typed reflection schema.
   - `LlmCriticAdapter` — adversarial pass on the reasoning trace.
   - `StaticVerifierAdapter` — schema/lint/typecheck dry-run; no LLM.
3. Make reflection MANDATORY before `validateRcaGeneratedPatch` writes any artifact: `start → plan → act → reflect → critic → verify → patch`.
4. Reflection output is stored as an audit-log event (TS-CAP-P0-16) so the chain of reasoning is reviewable.

### Coding standards

Reflection adapters return `Result<Reflection, ReflectionError>`; critic outputs are structured `{ accept: boolean; reasons: string[]; severity: Severity }`; verifier outputs are `Result<VerificationReport, VerificationError>`.

### Strict mechanical acceptance

- [ ] All build/lint/test gates green.
- [ ] `tests/contract/ports/reflection.shape.test.ts`, `critic.shape.test.ts`, `verifier.shape.test.ts` pass.
- [ ] `tests/integration/application/rcaCodefix.reflection.integration.test.ts` — full RCA→reflection→critic→verifier path; asserts patch is REJECTED when critic vetoes.

### Definition of done

- [ ] PR titled `feat(application): reflection / critic / verifier loop (closes TS-CAP-P0-05)`.
- [ ] New ADR `ADR-NNN-reflection-critic-verifier-loop.md`.

### Out of scope

Multi-agent debate / GAN-style critique loops; learned critic models.

---

## Evaluation, tracing & observability

## [TS-CAP-P0-06] OpenTelemetry GenAI semantic conventions

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:observability` + `area:runtime` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 2.

### Why

`gen_ai.*` semantic conventions are the OpenTelemetry standard for agent telemetry. Deep research §10.2: every enterprise observability vendor has converged on these attributes. W3C `traceparent` propagation across MCP, A2A, and JSON-RPC is the only way to get end-to-end traces.

### What (current state)

- `@opentelemetry/api@^1.9.0` and `@opentelemetry/semantic-conventions@^1.40.0` are deps but **no SDK is installed** and **no tracer is registered**.
- `src/runtime/index.ts` Fastify boot does NOT initialize OTEL.
- LLM, MCP, A2A calls emit no spans.

### How

1. Add deps: `npm i -E @opentelemetry/sdk-node@^0.55 @opentelemetry/auto-instrumentations-node@^0.55 @opentelemetry/exporter-trace-otlp-http@^0.55 @opentelemetry/instrumentation-fastify@^0.55 @opentelemetry/instrumentation-undici@^0.55`.
2. Author `src/runtime/telemetry/{telemetry.ts, telemetry.types.ts, telemetry.constants.ts, telemetry.spec.ts, index.ts}` exposing `bootstrapTelemetry(config: RuntimeConfig): Promise<NodeSDK>`.
3. Initialize the SDK FIRST in `src/runtime/index.ts` (before Fastify) so all subsequent imports auto-instrument.
4. Add helpers in `telemetry.ts` for the three agent-specific span shapes:
   - `withModelSpan(input, signal, fn)` → emits `gen_ai.system`, `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.operation.name=chat`.
   - `withToolSpan(toolName, input, fn)` → emits span name `mcp.tool.${toolName}` plus `gen_ai.operation.name=tool`.
   - `withA2ASpan(peerName, taskId, fn)` → emits span name `a2a.delegate.${peerName}` plus span links to peer trace.
5. Propagate W3C `traceparent` in MCP and A2A handlers (`src/protocols/`); apply on incoming and outgoing.
6. Honor `OTEL_EXPORTER_OTLP_ENDPOINT` env (validated by `RuntimeConfigSchema` in TS-P0-06).

### Coding standards

No bare `tracer.startSpan`; only `withXSpan` helpers; every span has `recordException` on `catch`; sensitive payload is captured behind `OTEL_INCLUDE_INPUTS=false` flag default.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/runtime/telemetry.shape.test.ts` (new) passes — asserts the helpers emit the documented attributes against `@opentelemetry/sdk-trace-base.InMemorySpanExporter`.
- [ ] `tests/integration/runtime/traceparent.integration.test.ts` — drives MCP→A2A end-to-end; assert single `traceparent` is preserved across both hops.

### Definition of done

- [ ] PR titled `feat(observability): OpenTelemetry GenAI semantic conventions (closes TS-CAP-P0-06)`.
- [ ] All gates green.
- [ ] New ADR `ADR-NNN-otel-genai-conventions.md`.
- [ ] `docs/runbooks/observability.md` covers OTLP endpoint config, span filtering, and PII redaction posture.

### Out of scope

Metrics + logs SDK (separate issue); custom OTEL backend (`Datadog`, `Honeycomb`, `Logfire`) configurations.

---

## [TS-CAP-P0-07] LangSmith / Langfuse / Braintrust trace export

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:observability` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 2.

### Why

OTEL spans alone do not give domain-aware agent observability. Deep research §10.2: LangSmith (`langsmith`, MIT) is the most TS-friendly LLM-aware tracing + eval data plane; Langfuse and Braintrust are valid alternatives. The kit must support **all three** behind one port.

### What (current state)

- No `TraceExporterPort`. No `langsmith` / `langfuse` / `braintrust` deps.
- No correlation between OTEL spans and model-eval datasets.

### How

1. Add deps (default + alternatives): `npm i -E langsmith@^0.3 langfuse@^3 braintrust@^0.x`.
2. Author `src/ports/traceExporter.port.ts` with `traceable<T>(fn: T, opts: TraceableOpts): T` and `flush(signal?: AbortSignal): Promise<void>`.
3. Adapters: `src/adapters/traceExporter/{langsmith,langfuse,braintrust}/`. Default = `langsmith`.
4. Wrap every reasoning strategy step (TS-CAP-P0-04), reflection (TS-CAP-P0-05), and tool call with `traceable`.
5. Cost / latency / token-accounting captured as span attributes consistent with `gen_ai.usage.*` from TS-CAP-P0-06.
6. Adapter chosen by `runtimeConfig.traceExporter: 'langsmith' | 'langfuse' | 'braintrust' | 'noop'`. Production must not be `noop`.

### Coding standards

`traceable` decorator is opt-in per call site; no implicit globals; PII redaction is applied (TS-P0-15) before emission; `flush()` honors AbortSignal so graceful shutdown is bounded.

### Strict mechanical acceptance

- [ ] All build/lint gates green.
- [ ] `tests/contract/adapters/traceExporter.contract.test.ts` (new) runs the same contract suite against all three adapters using mocks.
- [ ] `tests/integration/observability/langsmith.integration.test.ts` — gated behind `LANGSMITH_API_KEY` env; emits one trace and asserts the dataset row appears.

### Definition of done

- [ ] PR titled `feat(observability): LangSmith / Langfuse / Braintrust trace export (closes TS-CAP-P0-07)`.
- [ ] New ADR `ADR-NNN-trace-exporter-port.md`.

### Out of scope

Self-hosted Langfuse infrastructure; cost-budget alerting.

---

## [TS-CAP-P0-08] Three minimum eval suites in `tests/eval/`

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:tests` · **Area:** `area:tests` + `area:observability` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Sessions 2 + 5.

### Why

Deep research §10.2: enterprise agent kits MUST ship at least three eval suites — Static Golden, Production Trajectory, Pairwise Variant — gated in CI. Without them, regressions ship unobserved.

### What (current state)

- `vitest.config.ts` defines the `eval` project but contains zero tests.
- No `@mastra/evals` or `promptfoo` deps.
- `npm run test:eval` is a wired command but is a no-op today.

### How

1. Add deps: `npm i -DE @mastra/evals@^1 promptfoo@^0.x jstat@^1`.
2. Author `tests/eval/golden/{*.test.ts}` — 50–200 hand-curated cases with input + expected output / criteria + optional context. Use `@mastra/evals` `HallucinationMetric`, `AnswerRelevancyMetric`, `ToxicityMetric`, `FaithfulnessMetric`. Gates: hallucination ≤ 2%, relevancy ≥ 0.8, toxicity = 0.
3. Author `tests/eval/trajectory/sampling.test.ts` — sample 1% of production traces (via `TraceExporterPort` from TS-CAP-P0-07), re-run the same metrics, assert drift < 20%.
4. Author `tests/eval/pairwise/variant.test.ts` — runs two model configs (current + variant) over the same 100–500 cases; uses `jstat` for paired bootstrap CI; gate p < 0.05 for any regressed metric.
5. Add npm scripts: `test:eval:golden`, `test:eval:trajectory`, `test:eval:pairwise`.
6. Wire into CI: `golden` runs on every PR; `trajectory` runs nightly; `pairwise` runs on `feat/*` branches when an env hint says "variant ready".

### Coding standards

Eval data live under `tests/eval/<suite>/data/*.json`; deterministic seeds; no flaky tests; `it.concurrent` with `vitest.config.ts eval.timeout` raised to 120s.

### Strict mechanical acceptance

- [ ] `npm run test:eval:golden` exits 0 and reports gate pass/fail.
- [ ] `npm run test:eval:trajectory` exits 0 (or gracefully skips when no traces).
- [ ] `npm run test:eval:pairwise --variant=<config>` exits 0 with a printed CI table.
- [ ] `tests/contract/evalSuiteShape.test.ts` (new) asserts every suite has metric-gate metadata.

### Definition of done

- [ ] PR titled `feat(tests): three minimum eval suites (closes TS-CAP-P0-08)`.
- [ ] New ADR `ADR-NNN-three-eval-suites.md` covering acceptance bar + drift thresholds.
- [ ] `docs/runbooks/eval-runbook.md` covers golden-set authoring and pairwise comparison playbook.

### Out of scope

Live A/B traffic routing; LLM-as-judge ensemble methods.

---

## Memory & retrieval

## [TS-CAP-P0-09] Four-tier memory architecture

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:memory` + `area:policy-auth` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 4.

### Why

Deep research §10.4: production agents need four memory types — working (per-step scratchpad), episodic (per-session), semantic (long-term facts), procedural (skills/tools). The current single-tier SQLite memory only covers working memory; a unified compliance posture requires per-tier ports + adapters with per-tenant isolation.

### What (current state)

- `src/memory/index.ts` ~700 lines, single monolithic barrel exposing `LocalSqliteMemoryAdapter` (working memory only).
- No episodic / semantic / procedural distinction.
- `JailbreakPatternScanner` "allow if missing" pattern at line 407 (also in `TS-P0-15`).
- No GDPR cascade-erase, no encryption-at-rest enforcement, no tenant-scoped namespace.

### How

1. Refactor `src/memory/` into modular subfolders: `src/memory/{working,episodic,semantic,procedural}/<Name>/{Name.ts,Name.types.ts,Name.zod.ts,Name.spec.ts,index.ts}`.
2. Author four ports under `src/ports/`:
   - `workingMemory.port.ts` — read/write per-thread scratchpad.
   - `episodicMemory.port.ts` — search/insert per-session events with temporal queries.
   - `semanticMemory.port.ts` — vector + hybrid search over long-term facts.
   - `proceduralMemory.port.ts` — register/lookup tools and skills.
3. Default adapters:
   - Working: existing `LocalSqliteMemoryAdapter` promoted into `src/memory/working/sqlite/`.
   - Episodic: `@getzep/zep-cloud@^2` + `mem0ai@^0.1` adapters under `src/memory/episodic/{zep,mem0}/`.
   - Semantic: pgvector + `drizzle-orm@^0.36`, `@qdrant/js-client-rest@^1.13`, `@lancedb/lancedb@^0.18`, `@pinecone-database/pinecone@^4` under `src/memory/semantic/{pgvector,qdrant,lancedb,pinecone}/`.
   - Procedural: in-code `ToolRegistry` under `src/memory/procedural/inMemoryToolRegistry/`.
4. Per-tenant isolation: every adapter takes `tenantId: TenantId` (from TS-P0-01); reads/writes scoped to namespace `${tenantId}#${memoryType}` (Pinecone / Qdrant / Zep) or PostgreSQL RLS policy (pgvector).
5. Encryption: AES-256-GCM at rest via `@aws-sdk/client-kms` (already a dep family); TLS 1.3 in transit by default in all SDK clients.
6. GDPR: `eraseTenant(tenantId)` on every port; cascade-deletes across all memory tiers in one transaction; emits audit event (TS-CAP-P0-16).
7. Retention TTLs configurable per tier; defaults: 30–90 days raw conv, 1–3 years support logs.

### Coding standards

Adapter constructors take typed config, never raw env; ports return `Result<T, MemoryError>` (depends on TS-P0-04); branded `TenantId` (TS-P0-01) used everywhere; no `as Readonly<Record<string, unknown>>` casts (TS-P0-09).

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/ports/{workingMemory,episodicMemory,semanticMemory,proceduralMemory}.shape.test.ts` (new) all pass.
- [ ] `tests/integration/memory/{working,episodic,semantic,procedural}.integration.test.ts` (new) — one per tier — round-trip data and assert tenant isolation (tenant A read of tenant B namespace returns nothing).
- [ ] `tests/contract/memory/eraseTenant.test.ts` (new) — assert `eraseTenant(tenantA)` removes all four tiers' rows for tenant A and emits four audit events.

### Definition of done

- [ ] PR titled `feat(memory): four-tier memory architecture (closes TS-CAP-P0-09)`.
- [ ] New ADR `ADR-NNN-four-tier-memory.md` with the §10.4 mermaid diagram.
- [ ] `docs/compliance/memory-retention.md` lists TTLs and the GDPR/SOC 2/EU AI Act mapping table.

### Out of scope

Operating Zep / Pinecone tenants (operator concern); evaluating which adapter is best per workload (downstream benchmarking).

---

## [TS-CAP-P0-10] Hybrid retrieval + caching

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:memory` + `area:adapters` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 4.

### Why

Vector search alone misses keyword matches (codebase identifiers, error codes); BM25 alone misses semantic similarity. Reciprocal Rank Fusion is the 2026 default. Caching cuts cost ~40% on repeat queries.

### What (current state)

- No `RetrieverPort` or `CachePort`.
- No reranker. No prompt cache. Repeated identical model calls pay full token cost.

### How

1. Add deps: `npm i -E cohere-ai@^7 ioredis@^5 gptcache@^0.x`.
2. Author `src/ports/retriever.port.ts` with hybrid `search(query, k, opts)` returning fused results.
3. Adapters: `src/adapters/retriever/{vectorOnly,bm25Only,hybridRrf,withReranker}/`. Default = `withReranker` chaining `hybridRrf` → `cohere-rerank`.
4. Author `src/ports/cache.port.ts` with `get(key)` / `set(key, value, ttl)` semantics + AbortSignal.
5. Cache adapters: `src/adapters/cache/{anthropicPromptCache,openaiPromptCache,redisSemantic,inMemory}/`. Default = `redisSemantic` via `gptcache` + `ioredis`.
6. Idempotency-key cache integrates with TS-P0-18 — same hash strategy.

### Coding standards

Cache keys are deterministic (canonical-JSON of input — already in TS-P0-22); TTLs come from `runtimeConfig`; never log cache values (PII risk).

### Strict mechanical acceptance

- [ ] All build/lint gates green.
- [ ] `tests/contract/ports/{retriever,cache}.shape.test.ts` (new) pass.
- [ ] `tests/integration/memory/hybridRetrieval.integration.test.ts` — 100-row pgvector + BM25 fixture; asserts RRF fused output beats vector-only on a hand-labeled relevance set by ≥ 10%.
- [ ] `tests/integration/cache/redisSemantic.integration.test.ts` — Testcontainers Redis, asserts cache hit on second identical query.

### Definition of done

- [ ] PR titled `feat(memory): hybrid retrieval + caching (closes TS-CAP-P0-10)`.
- [ ] New ADR `ADR-NNN-hybrid-retrieval-and-caching.md`.

### Out of scope

On-device embedding models; query expansion; learned reranker fine-tuning.

---

## Code-fix & RCA capability stack

## [TS-CAP-P0-11] AST + repo manipulation foundation

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:rca-codefix` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 3.

### Why

Code-fix agents that produce diffs by raw string concat hallucinate frequently. Deep research §10.3: AST-grounded patch generation lifts SWE-Bench resolve rate by 8–15 pts. The kit must ship the four canonical primitives (parse, structural search/replace, type-aware refactor, repo ops) behind ports.

### What (current state)

- `CursorCliCodeAgentAdapter` shells out to `cursor cli` for end-to-end patch generation; no in-process AST tooling.
- No `AstAnalyzerPort`, `StructuralRefactorPort`, `TypeAwareRefactorPort`, `RepoOperationsPort`.

### How

1. Add deps: `npm i -E web-tree-sitter@^0.24 @ast-grep/napi@^0.32 ts-morph@^25 simple-git@^3.27`.
2. Author the four ports under `src/ports/`. Each port is single-method-rich (focused contract).
3. Adapters under `src/adapters/codeFix/`:
   - `treeSitterAst/` (parses ~40 languages).
   - `astGrepStructural/` (structural search/replace).
   - `tsMorphTypeAware/` (TypeScript-only, full type info).
   - `simpleGitRepoOps/` (clone, branch, apply, commit, push, diff).
4. Compose them under a higher-level `PatchGeneratorPort` in `src/application/codeFix/patchGenerator/` whose default adapter is `LlmGuidedAstPatchAdapter` (LLM picks transformations; ts-morph applies them; simple-git produces the diff). The existing `CursorCliCodeAgentAdapter` becomes one alternative adapter behind the same port.
5. Wire into `RcaCodefixService.start` (existing).

### Coding standards

Adapters cache parsers at the module level (parser init is expensive); all paths normalized via `node:path/posix`; `signal?: AbortSignal` everywhere; no shell-out for parsing operations.

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `tests/contract/ports/{astAnalyzer,structuralRefactor,typeAwareRefactor,repoOperations}.shape.test.ts` (new) all pass.
- [ ] `tests/integration/codeFix/patchGenerator.golden.integration.test.ts` — fixture repo with 5 hand-crafted issues; assert agent produces a unified diff that applies cleanly via `git apply`.

### Definition of done

- [ ] PR titled `feat(rca-codefix): AST + repo manipulation foundation (closes TS-CAP-P0-11)`.
- [ ] New ADR `ADR-NNN-ast-grounded-patch-generation.md`.

### Out of scope

Multi-language patch generation beyond JS/TS/Python (extension issue); semgrep / CodeQL integration (TS-CAP-P0-15 covers semgrep policy gates).

---

## [TS-CAP-P0-12] Sandboxed patch execution

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:sandbox` + `area:adapters` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 3.

### Why

Running agent-generated code in-process is unsafe (RCE, data exfil, credential theft, network egress). Deep research §10.3: sandbox-or-die. Three default adapters cover the matrix: `@e2b/sdk` (managed), `testcontainers` (Docker, CI), Firecracker (AgentCore Runtime).

### What (current state)

- No `SandboxExecutorPort`. Patches are dry-run by `validateRcaGeneratedPatch` only via static checks.
- `cursor cli` `spawn` (TS-P0-10) has no sandbox, no resource limits, no egress allow-list.

### How

1. Add deps: `npm i -E @e2b/sdk@^0.34 testcontainers@^10`.
2. Author `src/ports/sandboxExecutor.port.ts` — `apply(patch, signal)`, `run(command, opts, signal)`, `runFullSuite(opts, signal)`, `close(signal)`. All cancellable.
3. Adapters under `src/adapters/sandbox/`:
   - `e2b/` — managed cloud sandbox.
   - `testcontainersDocker/` — local Docker, used in CI.
   - `firecrackerAgentCore/` — AWS Bedrock AgentCore Runtime.
4. Resource limits: configurable CPU / mem caps; default network egress allow-list = `[]` (deny all); no metadata-service access (`169.254.169.254` blocked); time-bounded with `AbortSignal.timeout`.
5. Wire `validateRcaGeneratedPatch` to invoke `SandboxExecutorPort.runFullSuite` after static gates pass and BEFORE artifact write.

### Coding standards

`close` always called in `finally`; AbortSignal propagated to underlying SDKs; secrets never passed in env to sandbox (use mounted file with restrictive perms); audit-log every sandbox invocation (TS-CAP-P0-16).

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `tests/contract/ports/sandboxExecutor.shape.test.ts` (new) passes.
- [ ] `tests/contract/adapters/sandbox.contract.test.ts` (new) — same contract suite against e2b mock + real testcontainers Docker.
- [ ] `tests/integration/sandbox/networkAllowList.integration.test.ts` — assert egress to disallowed host fails.
- [ ] `tests/integration/sandbox/abortSignal.integration.test.ts` — assert `signal.abort()` kills the sandbox process within 1 s.

### Definition of done

- [ ] PR titled `feat(sandbox): sandboxed patch execution (closes TS-CAP-P0-12)`.
- [ ] New ADR `ADR-NNN-sandboxed-patch-execution.md`.
- [ ] `docs/runbooks/sandbox-runbook.md` — operator guide for self-hosted Firecracker.

### Out of scope

Productionizing Firecracker microVM infra; Daytona / Modal alternatives (separate issues).

---

## [TS-CAP-P0-13] SWE-Bench-Lite local eval target

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:tests` · **Area:** `area:tests` + `area:rca-codefix` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 3.

### Why

SWE-Bench-Lite is the industry-standard benchmark for code-fix agents. Without a local CI gate, agent quality drifts silently.

### What (current state)

- No `tests/eval/swe-bench/` project.
- No npm script `test:eval:swe-bench`.

### How

1. Author `tests/eval/swe-bench/{harness,fixtures,index.test.ts}` driven by `testcontainers` (TS-CAP-P0-12).
2. Each fixture in `tests/eval/swe-bench/fixtures/<task-id>/{problem.json, repro.sh, expected_test.sh}`. Start with the 30 smallest SWE-Bench-Lite tasks (subset can be extended).
3. The harness (a) clones the fixture repo into a sandboxed container, (b) feeds `problem.json` to the agent under test (`PatchGeneratorPort` from TS-CAP-P0-11), (c) applies the agent's diff, (d) runs `expected_test.sh`, (e) records pass/fail.
4. Aggregate as resolve-rate; gate at ≥ 30% initially; ratchet upward.
5. Add npm script `test:eval:swe-bench` and wire to CI nightly job.

### Coding standards

Harness is deterministic; LLM calls use `temperature: 0` and a frozen model snapshot; flaky-test budget = 0 (re-runs only on infrastructure failure).

### Strict mechanical acceptance

- [ ] `npm run test:eval:swe-bench` runs and prints a JSON report to `.artifacts/swe-bench-results.json`.
- [ ] `tests/contract/eval/sweBenchHarnessShape.test.ts` (new) asserts the harness exposes the contracted entry points.
- [ ] CI nightly workflow `swe-bench-eval.yml` posts the resolve-rate to a `swe-bench` GitHub badge.

### Definition of done

- [ ] PR titled `feat(tests): SWE-Bench-Lite local eval target (closes TS-CAP-P0-13)`.
- [ ] New ADR `ADR-NNN-swe-bench-lite-as-ci-gate.md`.
- [ ] `docs/runbooks/swe-bench-runbook.md` — adding new tasks, ratcheting the gate.

### Out of scope

Full SWE-Bench (50–100x slower than Lite); MultiPL-E / BigCodeBench / LiveCodeBench (separate issues if needed).

---

## Safety & guardrails

## [TS-CAP-P0-14] Prompt-injection defense layer (multi-adapter, fail-closed)

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:policy-auth` + `area:adapters` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 5.

### Why

Deep research §10.5 + OWASP LLM01 (Prompt Injection): the #1 LLM threat. No single detector is reliable; defense in depth requires chain (pattern + Rebuff + cloud guardrail). The current "allow-on-missing" default in `JailbreakPatternScanner` is unsafe.

### What (current state)

- `src/memory/index.ts:407` allows the message through when no scanner is configured (`?? true`).
- `JailbreakPatternScanner` is the only adapter; no Rebuff, no Lakera, no Bedrock Guardrails.
- No `PromptInjectionDefensePort` — the scanner is consumed directly.

### How

1. Add deps: `npm i -E rebuff@^0.x @azure/ai-content-safety@^1`.
2. Author `src/ports/promptInjectionDefense.port.ts` — `scan(input: ScanInput, signal?: AbortSignal): Promise<Result<ScanDecision, ScanError>>` where `ScanDecision = { allow: true } | { allow: false; reason: string; severity: Severity; tags: readonly string[] }`.
3. Adapters under `src/adapters/promptInjectionDefense/`:
   - `pattern/` — existing `JailbreakPatternScanner`.
   - `rebuff/` — `rebuff` SDK + canary tokens + vector DB heuristic.
   - `lakeraGuard/` — Lakera Guard HTTP API.
   - `microsoftPromptShields/` — `@azure/ai-content-safety`.
   - `awsBedrockGuardrails/` — `@aws-sdk/client-bedrock-runtime` `ApplyGuardrail`.
4. Compose chain via `ChainedDefenseAdapter` — runs adapters in order, **fail-closed** if any block. Default chain = `[pattern, rebuff, awsBedrockGuardrails]`.
5. Replace `?? true` allow-on-missing with **deny when no adapter configured** in production; allow only via explicit dev config flag (depends on TS-P0-15).
6. Apply on memory write AND retrieval (TS-P0-15) AND tool-call inputs.

### Coding standards

Decisions log audit events with `severity` + `tags`; defense chain emits OTEL spans (TS-CAP-P0-06) for each adapter; no false-allow on adapter timeout (treat timeout as block).

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `tests/contract/ports/promptInjectionDefense.shape.test.ts` (new) passes.
- [ ] `tests/integration/policy/promptInjection.failClosed.integration.test.ts` (new) — assert no adapter configured ⇒ `allow: false` in production-config mode.
- [ ] `tests/integration/policy/promptInjection.chain.integration.test.ts` — assert each chain element runs in order, first block stops the chain.

### Definition of done

- [ ] PR titled `feat(policy): prompt-injection defense layer (closes TS-CAP-P0-14)`.
- [ ] New ADR `ADR-NNN-prompt-injection-defense-chain.md`.
- [ ] `docs/THREAT_MODEL.md` updated with the OWASP LLM01 mitigation map.

### Out of scope

Garak deep-redteam suite (a downstream nightly CI gate); training a custom injection classifier.

---

## [TS-CAP-P0-15] Policy engine for tool authorization (OPA / Cedar)

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:policy-auth` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 5.

### Why

Hard-coded allow-lists are unauditable, untestable, and inflexible. Deep research §10.5: OPA-WASM / Cedar / Casbin enable declarative, signed, versioned ABAC policy. Compliance-bearing actions (tool calls, memory access, A2A delegations) all need it.

### What (current state)

- `src/policy/index.ts` `authorize()` is ad-hoc allow-list code; no separation of policy-as-data from policy-as-code.
- No policy bundle versioning or signing.

### How

1. Add deps: `npm i -E @open-policy-agent/opa-wasm@^0.5`.
2. Author `src/ports/policyEngine.port.ts` — `evaluate<T>(policyId, input, signal): Promise<Result<T, PolicyError>>` returning typed decisions.
3. Adapters under `src/adapters/policy/`: `opaWasm/` (default), `cedarWasm/`, `casbin/`.
4. Policy bundles live under `policies/<bundle>/{policy.rego, bundle.json, signature.sig}`. Sign with `@sigstore/sign` (TS-CAP-P0-16) at build time.
5. Refactor `src/policy/index.ts authorize` to `policyEngine.evaluate('authorize.v1', { tenant, principal, tool, action })`.
6. Per-tool, per-tenant, per-action ABAC; explicit `deny` overrides any `allow`.

### Coding standards

Policy module imports nothing from `application/` (avoid layer violations); decisions are pure functions of input (no I/O); bundle reload is atomic.

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `tests/contract/ports/policyEngine.shape.test.ts` (new) passes.
- [ ] `tests/contract/policy/bundleSignatures.test.ts` (new) — assert every bundle has a valid Sigstore signature.
- [ ] `tests/integration/policy/policyEngine.opa.integration.test.ts` — golden Rego cases assert allow/deny matrix.

### Definition of done

- [ ] PR titled `feat(policy): policy engine for tool authorization (closes TS-CAP-P0-15)`.
- [ ] New ADR `ADR-NNN-policy-engine-opa.md`.
- [ ] `docs/runbooks/policy-runbook.md` — bundle authoring, signing, rollout.

### Out of scope

UI for policy editing; live policy hot-reload from S3.

---

## [TS-CAP-P0-16] Tamper-evident audit logs (Sigstore + hash chain)

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:supply-chain` + `area:observability` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 5.

### Why

EU AI Act Art. 12 logging + SOC 2 audit + HIPAA + GDPR Art. 30: every agent-driven action must be auditable AND tamper-evident. Hash-chained + Sigstore-signed audit logs are the 2026 standard.

### What (current state)

- `src/ports/audit.port.ts` exists; current adapter writes plain JSON to a file or no-op.
- No hash chain. No signing. No tamper detection.

### How

1. Add deps: `npm i -E @sigstore/sign@^3 @sigstore/verify@^2`.
2. Extend `audit.port.ts` so emitted events are typed `AuditEvent = { id, ts, tenantId, principalId?, action, target, decision, correlationId, prevHash, hash, signature }`.
3. Adapter `src/adapters/audit/sigstoreHashChained/`:
   - `hash = sha256(canonicalJson({ ...rest, prevHash }))` (canonical-JSON from TS-P0-22).
   - `signature = sign(hash, signingKey)` via `@sigstore/sign`.
   - Append-only storage; `prevHash` chains every event.
4. CloudTrail integration is optional alternative adapter `src/adapters/audit/cloudtrail/`.
5. Verifier CLI `scripts/verifyAuditChain.ts` — reads the chain, verifies every signature, asserts `event[i].prevHash === event[i-1].hash`.

### Coding standards

Audit writes are async-fire-and-forget bounded by AbortSignal; store path / S3 bucket configurable via `runtimeConfig`; the signing key is fetched via `@aws-sdk/client-secrets-manager` (already a dep).

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `tests/integration/audit/hashChain.integration.test.ts` (new) — write 100 events, assert chain verifies; tamper one event, assert verification fails at that index.
- [ ] `npm run audit:verify` (new script invoking `scripts/verifyAuditChain.ts`) exits 0 on a valid chain.

### Definition of done

- [ ] PR titled `feat(audit): Sigstore-signed hash-chained audit log (closes TS-CAP-P0-16)`.
- [ ] New ADR `ADR-NNN-tamper-evident-audit.md`.
- [ ] `docs/compliance/audit-evidence.md` — auditor-friendly explanation.

### Out of scope

Centralized SIEM ingestion; long-term S3 Object Lock retention configuration (operator concern).

---

## Protocol completeness

## [TS-CAP-P0-17] MCP 2025-06-18 server (full spec)

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:protocols` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 6.

### Why

MCP is the 2026 standard for agent-to-tool interop. The current repo has `@modelcontextprotocol/sdk@^1.29.0` as a dep but ships only a stub `/jsonrpc` route returning `{ ok: true }`. The full spec must be implemented for the kit to be enterprise-ready.

### What (current state)

- `src/runtime/index.ts:220` is `app.post('/jsonrpc', () => ({ ok: true }))`.
- `src/protocols/index.ts` is a near-empty barrel.
- No `tools/list`, `tools/call`, `resources/*`, `prompts/*`, `sampling/*`, `roots/list`, `elicitation`, `completion`.
- No OAuth 2.0 / Bearer / mTLS auth at the MCP transport layer (only Fastify-level auth on REST routes).

### How

1. Use existing dep `@modelcontextprotocol/sdk@^1.29.0`.
2. Author `src/protocols/mcp/{server,toolHandlers,resourceHandlers,promptHandlers,samplingHandlers,rootsHandlers,elicitationHandlers,completionHandlers,auth,index}.ts`.
3. Each handler module is thin and delegates to the existing application services (`TaskService`, `ContractsService`, `RcaCodefixService`, etc.).
4. Auth: integrate `@fastify/jwt` (already a dep) for Bearer; `mTLS` via `https.createServer` options on the streamable-HTTP transport; OAuth 2.0 via `fast-jwt` (already a dep).
5. Streamable HTTP transport via the SDK's built-in `StreamableHTTPServerTransport`.
6. Replaces the `/jsonrpc` stub; per-method registry from `TS-P0-08` is reused.

### Coding standards

All handler input validated via Zod (TS-P0-07/TS-P0-08); response shapes typed and re-exported in `etc/api-report.md`; cancellation (TS-P0-10) honored.

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `tests/contract/mcpJsonRpcServer.test.ts` passes against the real server.
- [ ] `tests/e2e/mcp.e2e.test.ts` (new) — `tools/list` then `tools/call` over real HTTP transport, with Bearer auth and traceparent propagation.
- [ ] `tests/contract/mcpSpecConformance.test.ts` (new) — runs the upstream MCP conformance fixtures against the server.

### Definition of done

- [ ] PR titled `feat(protocols): MCP 2025-06-18 full server (closes TS-CAP-P0-17)`.
- [ ] New ADR `ADR-NNN-mcp-server.md`.
- [ ] `docs/runbooks/mcp-runbook.md`.

### Out of scope

Building MCP clients (the kit ships a server; clients are downstream); custom transports beyond stdio + streamable HTTP.

---

## [TS-CAP-P0-18] A2A v0.5+ server with signed agent cards

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:protocols` + `area:policy-auth` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 6.

### Why

Agent-to-Agent v0.5+ enables cross-organization agent federation. Signed agent cards (`agent.json` JWS) establish trust between peers without out-of-band coordination. Without A2A the kit cannot participate in agent marketplaces or multi-org workflows.

### What (current state)

- `src/runtime/index.ts:217-218` returns the full `agentCard` (with `authentication?: unknown`) on bearer header presence (also flagged by TS-P0-17 hygiene).
- No A2A task lifecycle, no push notifications, no JWS-signed agent card.
- No `src/protocols/a2a/` subfolder.

### How

1. Add deps: `npm i -E jose@^5` (already needed by other issues).
2. Author `src/protocols/a2a/{server,agentCard,tasks,push,streaming,blob,index}.ts` under the modular folder contract.
3. Implement A2A v0.5+ task lifecycle: `tasks/create`, `tasks/get`, `tasks/cancel`, push-notification webhooks, SSE streaming for token-by-token output, opaque blob handling for large attachments.
4. `agent.json` becomes a signed JWS via `jose@^5`; signing key in Secrets Manager. Public agent card lives at `/.well-known/agent.json`; private fields are gated by Bearer auth from TS-P0-17.
5. Trust model: peer agents must verify the JWS against the issuer's JWKS; revocation list under `/.well-known/agent-revocation.json`.
6. Leverages OTEL `a2a.delegate.<peer>` spans from TS-CAP-P0-06.

### Coding standards

Public agent-card view is a strict subset Zod schema; private view is gated; no `unknown` in returned shape; W3C `traceparent` carried in every outgoing A2A request.

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `tests/contract/a2aJsonRpcServer.test.ts` passes.
- [ ] `tests/integration/a2a/signedAgentCard.integration.test.ts` (new) — sign, distribute, peer-verify, revoke.
- [ ] `tests/e2e/a2a.e2e.test.ts` — task lifecycle end-to-end with two `createRuntimeApp` instances acting as peers.

### Definition of done

- [ ] PR titled `feat(protocols): A2A v0.5+ with signed agent cards (closes TS-CAP-P0-18)`.
- [ ] New ADR `ADR-NNN-a2a-signed-agent-cards.md`.
- [ ] `docs/runbooks/a2a-runbook.md` — agent-card signing key rotation playbook.

### Out of scope

A2A v0.6 / v1.0 prep (track upstream); directory / discovery service.

---

## Developer experience & SDK

## [TS-CAP-P0-19] OpenAPI 3.1 emitter from Zod schemas

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:docs` + `area:protocols` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 6.

### Why

Hand-maintained OpenAPI specs drift. Deep research §10.6: emit OpenAPI 3.1 from the same Zod schemas used at runtime — single source of truth.

### What (current state)

- No `/openapi.json` route. No OpenAPI emission. The `tests/contract/openapiLint.test.ts` is a placeholder.
- `BACKLOG.md` P5-19 references `npm run docs:openapi-lint` but it does not exist.

### How

1. Add deps: `npm i -E @anatine/zod-openapi@^2`.
2. Author `src/protocols/openapi/{emitter,routes,index}.ts`.
3. `emitter.ts` walks every Zod schema in `src/schemas/` (existing folder) and produces OpenAPI 3.1 paths + components. The route `GET /openapi.json` returns the spec.
4. Add `npm run docs:openapi-lint` running `redocly lint` (`@redocly/cli`) on the emitted spec.
5. Wire the emitter output into `etc/api-report.md` so api-extractor stays in sync.

### Coding standards

Emitter runs in CI on every PR; spec is checked into `etc/openapi.yaml` so PRs surface diff in review.

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `npm run docs:openapi-lint` exits 0.
- [ ] `tests/contract/openapiLint.test.ts` passes.
- [ ] `tests/contract/openapi/openapiSchemaConformance.test.ts` (new) — for every JSON-RPC method registered in TS-P0-08, assert there's a matching OpenAPI path.

### Definition of done

- [ ] PR titled `feat(docs): OpenAPI 3.1 emitter from Zod schemas (closes TS-CAP-P0-19)`.
- [ ] New ADR `ADR-NNN-openapi-from-zod.md`.

### Out of scope

Spec-versioning + deprecation policy (separate issue); Stoplight / Redocly hosting.

---

## [TS-CAP-P0-20] Type-safe SDK client generation from OpenAPI

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:sdk` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 6.

### Why

Hand-written SDK clients are the source of the `as unknown as RuntimeHealth` cast in `src/sdk/index.ts:91` (TS-P0-03). Generating from OpenAPI eliminates the cast and keeps the public client surface in lock-step with the server.

### What (current state)

- `src/sdk/index.ts` is hand-written; uses `as unknown as RuntimeHealth` (TS-P0-03 hygiene fix).
- No generator pipeline.

### How

1. Add devDep: `npm i -DE openapi-typescript@^7` (alternative: `@hey-api/openapi-ts@^0.x`).
2. Add npm script `sdk:generate` running `openapi-typescript etc/openapi.yaml -o src/sdk/generated/types.ts` plus a small wrapper file `src/sdk/generated/client.ts` that the hand-written `src/sdk/index.ts` re-exports verbatim.
3. The wrapper enforces per-method retries, idempotency keys (TS-P0-18), and AbortSignal forwarding.
4. CI gate: `npm run sdk:generate && git diff --exit-code src/sdk/generated/` — fails the PR if generated output drifts from committed.

### Coding standards

Generated files include the standard "DO NOT EDIT" header (rules §"Generated Code"); the wrapper module is the only file external consumers import from.

### Strict mechanical acceptance

- [ ] All build/lint/boundaries gates green.
- [ ] `npm run sdk:generate` exits 0; `git diff --exit-code src/sdk/generated/` exits 0.
- [ ] `tests/contract/sdk/sdkOpenapiParity.test.ts` (new) — assert that for every endpoint emitted by TS-CAP-P0-19 there's a typed client method.
- [ ] `npm run typecheck` confirms there are no remaining `as unknown as` casts in `src/sdk/`.

### Definition of done

- [ ] PR titled `feat(sdk): type-safe SDK client from OpenAPI (closes TS-CAP-P0-20)`.
- [ ] New ADR `ADR-NNN-generated-sdk-client.md`.

### Out of scope

Multi-language SDKs (Python, Go, Java) — the kit ships only TypeScript; cross-version compatibility shims.

---

## Appendix A — Deep-research transcript references

| Session | Topic | Transcript file |
|---|---|---|
| 1 | Orchestration & model abstraction (Vercel AI SDK, LangGraph, Temporal, OpenAI Agents, Anthropic, Inngest, Trigger.dev, Semantic Kernel, Cloudflare, Bedrock AgentCore) | `agent-tools/96d20f99-7d95-479f-85e1-e5f8f01640b4.txt` |
| 2 | Evaluation, observability & tracing (OTEL-GenAI, LangSmith, Langfuse, Braintrust, Phoenix, Helicone, Datadog, AgentCore Observability, `@mastra/evals`, promptfoo, DeepEval) | `agent-tools/cb7b05d9-3a7c-4fa3-a72b-a37fcf577318.txt` |
| 3 | Code-fix / RCA / SWE-style agents (tree-sitter, ast-grep, ts-morph, simple-git, LanceDB, e2b, testcontainers, Firecracker, SWE-Bench, validation gates) | `agent-tools/7eaa0969-9377-429d-bac2-b69ecd8094fd.txt` |
| 4 | Memory & retrieval (Mem0, Zep, LangGraph memory, pgvector, Qdrant, Pinecone, LanceDB, Weaviate, Kùzu, prompt caching, semantic cache, GDPR, EU AI Act) | `agent-tools/7f9610ca-ae46-46ad-a83a-5c47d2a6f429.txt` |
| 5 | Safety & guardrails (OWASP LLM Top 10, MITRE ATLAS, NIST AI RMF, Rebuff, Lakera, NeMo, Bedrock Guardrails, Llama Guard, OPA, Cedar, Casbin, jose, Sigstore, garak, pyrit) | `agent-tools/69dc9b40-6f2a-4fc7-9b88-7084cc6d95c6.txt` |
| 6 | Protocols & interop (MCP 2025-06-18, A2A v0.5+, JSON-RPC, OpenAPI 3.1, Connect-ES, AsyncAPI, AWS Bedrock AgentCore primitives, signed agent cards, OAuth 2.0 / mTLS) | `agent-tools/037bc899-25b3-43f3-a570-89ae12da6e75.txt` |
