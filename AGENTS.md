# Agents in the va-op-alpha-ts pod

`va-op-alpha-ts` is the TypeScript port of the `va-op-alpha` pod. It
ships a single deployable runtime that hosts many agents. Each agent
owns its own slice of the pod (the eight verticals — soul, skills,
tools, router, memory, manners, evaluation, orchestration — shipped
as markdown contracts under the agent's `contracts/` folder) and
exposes its capabilities over the **Agent2Agent (A2A)** JSON-RPC
protocol with optional **LangGraph** orchestration inside.

This document is the index every reader can use to:

1. See which agents currently live in the pod.
2. Understand how to add a new agent.
3. Find the contracts each agent satisfies.

For the conventions every new agent must follow, read
`.cursor/rules/10-agent-scaffolding.mdc`.

## Deployment surfaces

The pod exposes two equivalent invocation surfaces:

- **Local / containerized HTTP** (`src/server.ts` →
  `dist/server.js`, used by `Dockerfile`): bearer-gated
  `POST /jsonrpc` plus `GET /health` and
  `GET /.well-known/agent.json`. Suitable for local dev,
  docker-compose, ECS / EKS / k8s.
- **Bedrock AgentCore Runtime** (`src/runtime/agentcoreEntrypoint.ts`
  → `dist/runtime/agentcoreEntrypoint.js`, used by
  `Dockerfile.agentcore`): exposes the AgentCore HTTP contract
  (`GET /ping`, `POST /invocations`) and routes payloads through the
  same agent registry. Mirrors `va-op-alpha`'s Python pod
  (`va_op_alpha.runtime.agentcore_app`) one-for-one so a single
  AgentCore caller can speak to either pod.

For the AgentCore deployment runbook (build → ECR push →
`bedrock-agentcore-control:create-agent-runtime` → smoke), see
`docs/architecture/agentcore-deployment.md`.

## Agent index

| Agent            | Path                         | A2A namespace                                   | Status   | Notes                                                                            |
| ---------------- | ---------------------------- | ----------------------------------------------- | -------- | -------------------------------------------------------------------------------- |
| `hello_agent`    | `src/agents/hello_agent/`    | `hello/say`, `hello/status`                     | active   | Reference agent — deterministic LangGraph (`plan` → `respond`) over A2A.         |
| `echo_agent`     | `src/agents/echo_agent/`     | `echo/transform`, `echo/status`                 | active   | Canonical second agent — consumes upstream agent output in the multi-agent demo. |
| `infra_validate` | `src/agents/infra_validate/` | `infra-validate/start`, `infra-validate/status` | active   | Infrastructure validation — exercises S3 (audit log) and PostgreSQL (sessions).  |
| `_template`      | `src/agents/_template/`      | (none)                                          | scaffold | Copy this folder via `npm run new-agent <name>` to create a new agent.           |

The active rows above mirror the entries in
`src/agents/index.ts::createAgentRegistry`. Keep them in sync when
registering a new agent. The `_template` row is intentionally
**not** registered — it exists only as a copy-source for the
`new-agent` generator and lives under `src/agents/` so the same
TypeScript / lint / test toolchain that polices the real agents also
polices the skeleton.

## Adding a new agent

```bash
npm run new-agent <agent_name>
```

`<agent_name>` MUST be `snake_case` and start with a letter. The
generator at `scripts/newAgent.ts` copies `src/agents/_template/`
into `src/agents/<agent_name>/`, rewrites every `_template` /
`Template` token (and the `TEMPLATE_AGENT_TOOL_NAMES` constant) to
the new agent's name, bumps `AGENT_VERSION` from `0.0.0` to `0.1.0`,
and prints the **next steps** required to integrate the agent.

After the script runs, complete the integration manually:

1. Edit `src/agents/<agent_name>/constants.ts` — the generator seeds
   the methods as `<agent>/start` and `<agent>/status`. Replace
   them with the real A2A method names, scope bundles
   (`<NAME>_SCOPES`), and runtime defaults the agent needs.
2. Populate the eight vertical contracts under
   `src/agents/<agent_name>/contracts/` (`SOUL.md`, `SKILLS.md`,
   `TOOLS.md`, `ROUTER.md`, `MEMORY.md`, `MANNERS.md`,
   `EVALUATION.md`, `ORCHESTRATION.md`).
3. Implement `application.ts` (LangGraph + protocol-neutral service)
   and add tools under `tools/<surface>.ts`.
4. Update `certification.ts` with the agent's real golden scenarios.
5. Register the agent in `src/agents/index.ts::createAgentRegistry`
   (import its constants, service, and schemas; add a dispatcher
   branch and authorization-action mapping).
6. Add the new agent to the **Agent index** table above (path, A2A
   namespace, status, notes).
7. Add unit tests under `src/agents/<agent_name>/__tests__/`
   covering the A2A surface and any tool adapter you ship.
8. Run `npm run typecheck && npm run boundaries && npm test`.

## Per-agent layout

Every agent ships **markdown contracts for the eight verticals** plus a
small, **strict** set of TypeScript runtime layers. The verticals are
documentation-first by design — code in `constants.ts` /
`application.ts` / `tools/` / `certification.ts` implements what the
contracts specify. `src/agents/_template/` is the canonical skeleton
new agents are generated from; `hello_agent` and `echo_agent` are the
reference implementations of that skeleton with real LangGraph nodes,
contracts, and certification scenarios filled in.

The eight vertical contracts (under `src/agents/<name>/contracts/`):

| File               | Vertical      | Purpose                                           |
| ------------------ | ------------- | ------------------------------------------------- |
| `SOUL.md`          | identity      | Mission, persona, system prompt, non-goals.       |
| `SKILLS.md`        | skills        | Capability catalogue advertised in the AgentCard. |
| `TOOLS.md`         | tools         | External surfaces and how they're sandboxed.      |
| `ROUTER.md`        | router        | How requests route to planners / model profiles.  |
| `MEMORY.md`        | memory        | Stored shapes, retention, tenant scoping.         |
| `MANNERS.md`       | manners       | Tone, refusal phrasing, escalation script.        |
| `EVALUATION.md`    | evaluation    | Regression scenarios and parity gates.            |
| `ORCHESTRATION.md` | orchestration | A2A namespace, state machine, scopes.             |

The runtime layers (TypeScript, top-level inside `src/agents/<name>/`):

| Path               | Purpose                                                                                                              |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `index.ts`         | Package barrel — re-exports the agent's public surface (constants, service, certification, tools).                   |
| `constants.ts`     | Single source of truth: `AGENT_NAME`, `AGENT_VERSION`, `A2A_METHOD_*`, `A2A_METHOD_NAMESPACE`, `*_SCOPES`, defaults. |
| `application.ts`   | LangGraph + protocol-neutral service. Pure orchestration; no I/O at import time.                                     |
| `tools/`           | External-surface adapters, **one module per surface**. `index.ts` re-exports the public API.                         |
| `certification.ts` | Golden scenarios run by the pod's certification harness.                                                             |
| `contracts/`       | The eight vertical markdown files (above).                                                                           |

Per-vertical TypeScript stubs (`soul.ts`, `skills.ts`, …) are
**banned** — verticals are MD-only by design. A flat
`src/agents/<name>/adapters.ts` is also banned in the strict skeleton —
external surfaces belong in `tools/`.

## Soft isolation

Per-agent isolation is enforced by **naming and folder layout**, not by
import-x contracts. Code in `src/agents/<name>/` SHOULD NOT import
from `src/agents/<other>/`. If you find that you need to share code
between agents, move the shared code into a pod-wide platform module
under `src/<platform_module>/` instead.

## Pod-wide platform modules

These are shared across all agents and live outside `src/agents/`:

| Module                                                                 | Role                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/runtime/`                                                         | App factory, health, JSON-RPC routing, AgentCard.                                                      |
| `src/protocols/`                                                       | Wire constants (A2A, MCP, JSON-RPC envelopes).                                                         |
| `src/controllers/`                                                     | HTTP / JSON-RPC dispatcher with extensions.                                                            |
| `src/policy/`                                                          | Auth scopes, guardrails, chain.                                                                        |
| `src/schemas/`                                                         | Wire schemas (Zod + JSON Schema).                                                                      |
| `src/memory/`, `src/manners/`, `src/evaluation/`, `src/orchestration/` | Shared primitives the per-agent verticals build on.                                                    |
| `src/adapters/`, `src/ports/`                                          | Pod-wide adapter contracts and shared adapters.                                                        |
| `src/application/`                                                     | Pod-wide use cases (auth, contracts, agent-card).                                                      |
| `src/certification/`                                                   | Pod-wide certification orchestrators.                                                                  |
| `src/operations/`                                                      | AWS Bedrock AgentCore Registry / deployment helpers (publishable AgentCard, registry-record payloads). |
| `src/configs/`, `src/artifacts/`                                       | Manifest registry, artifact storage.                                                                   |
