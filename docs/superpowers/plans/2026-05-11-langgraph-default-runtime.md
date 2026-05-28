# LangGraph Default Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make LangGraph the default runtime execution path for the agent.

**Architecture:** Add a focused orchestration module that owns LangGraph state, nodes, and execution. Keep HTTP, controllers, and protocol registries unchanged; `RuntimeOrchestrator` delegates to the new workflow and emits the existing lifecycle events.

**Tech Stack:** TypeScript, Vitest, `@langchain/langgraph`, existing `LlmProviderPort`, existing `ToolExecutorPort`.

---

## File Structure

- Modify `package.json` and `package-lock.json` to add `@langchain/langgraph`.
- Create or replace `src/orchestration/index.ts` with graph state, deterministic test adapters, workflow options, and `LangGraphAgentWorkflow`.
- Modify `src/runtime/index.ts` so `RuntimeOrchestrator` delegates to `LangGraphAgentWorkflow` by default.
- Add `src/orchestration/__tests__/langGraphWorkflow.test.ts` for graph behavior.
- Update `src/runtime/__tests__/runtimeApp.test.ts` for default LangGraph delegation.

## Task 1: Dependency

- [ ] Add `@langchain/langgraph` using npm.
- [ ] Verify `package.json` and `package-lock.json` update without unrelated churn.

## Task 2: Orchestration Tests

- [ ] Write a failing test that a deterministic LLM final response completes a LangGraph workflow.
- [ ] Write a failing test that a structured tool request calls `ToolExecutorPort` and feeds an observation back into the next LLM call.
- [ ] Write a failing test that a repeated tool request stops with `awaiting_human` when `maxSteps` is reached.

## Task 3: Orchestration Implementation

- [ ] Implement `LangGraphAgentWorkflow`.
- [ ] Implement deterministic fallback LLM and no-op tool executor for tests/local runtime.
- [ ] Export workflow types from `src/orchestration/index.ts`.
- [ ] Run orchestration tests until green.

## Task 4: Runtime Delegation

- [ ] Update `RuntimeFlowResult` to expose LangGraph execution details.
- [ ] Update `RuntimeOrchestrator` constructor options to accept an optional workflow.
- [ ] Delegate `RuntimeOrchestrator.run()` to the workflow by default.
- [ ] Update runtime tests and run them until green.

## Task 5: Verification

- [ ] Run focused unit tests for orchestration and runtime.
- [ ] Run typecheck.
- [ ] Read lints for changed files and fix introduced diagnostics.
