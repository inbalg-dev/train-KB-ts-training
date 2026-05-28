# BACKLOG.md — `va-op-alpha-ts`

> **Authoritative status:** Generated **2026-05-06** from
> `implementation_andrules.md` (15 sections, 14,035 lines). Every issue below
> traces back to a section anchor and an acceptance criterion derived from it.
>
> **How to use this file.**
> 1. Issues are grouped by **priority (P0 → P5)** and inside each group sorted
>    by build-order (earlier issues unblock later ones).
> 2. Each row carries a stable **issue ID** (`P{n}-{NN}`), a **milestone**
>    (`v0.1.0` alpha → `v1.1.0` post-GA), the **owner layer**, and a
>    **mechanical acceptance** check (a script, a test, or a workflow exit
>    code) so completion is verifiable, not opinion.
> 3. The companion script `scripts/seed-github-issues.ts` parses this file and
>    creates the corresponding GitHub issues with the right labels and
>    milestones via the `gh` CLI. See §6.
>
> **Source-of-truth coupling.** When this backlog disagrees with
> `implementation_andrules.md`, the plan wins; this file is regenerated. To
> re-sync after a plan edit, run `npm run backlog:sync` (see §6.2).

## Table of Contents

- [§1. Conventions](#1-conventions)
- [§2. Statistics summary](#2-statistics-summary)
- [§3. Quick navigation — by area](#3-quick-navigation--by-area)
- [§4. Priority-ordered backlog](#4-priority-ordered-backlog)
  - [P0 — Critical-path foundation & security base (must ship first)](#p0--critical-path-foundation--security-base-must-ship-first)
  - [P1 — Foundation layers, schemas, ports (build the spine)](#p1--foundation-layers-schemas-ports-build-the-spine)
  - [P2 — Core capabilities & security hardening (build the agent)](#p2--core-capabilities--security-hardening-build-the-agent)
  - [P3 — Quality enforcement & tests (lock the bar)](#p3--quality-enforcement--tests-lock-the-bar)
  - [P4 — DevOps, workflows, deployment (ship it)](#p4--devops-workflows-deployment-ship-it)
  - [P5 — OSS readiness & documentation (open it)](#p5--oss-readiness--documentation-open-it)
- [§5. Dependency graph (mermaid)](#5-dependency-graph-mermaid)
- [§6. GitHub-issue seeding](#6-github-issue-seeding)
- [§7. Re-sync & maintenance](#7-re-sync--maintenance)

---

## §1. Conventions

### §1.1 Issue ID

`P{N}-{NN}` where `N ∈ {0..5}` is the priority and `NN` is build-order rank.
IDs are stable. New issues append to the end of their priority group; never
renumber existing IDs.

### §1.2 Priority semantics

| Priority | Meaning | Milestone | Lifetime |
|:--:|---|---|---|
| **P0** | Blocking. Repo cannot accept *any* code until this lands. | `v0.1.0-alpha.1` | days |
| **P1** | Foundation layer. P2/P3 cannot start without it. | `v0.1.0-alpha.X` | 1-2 weeks |
| **P2** | Core capability or critical security hardening — required for v1 GA. | `v0.2.0-beta.X` → `v1.0.0` | 2-4 weeks |
| **P3** | Quality enforcement, contract tests, JSDoc / release-notes / ESLint pillars — required for v1 GA. | `v0.2.0-beta.X` → `v1.0.0` | 2-4 weeks |
| **P4** | DevOps surface — CI workflows, deployment, ops scripts. Required for production deploy. | `v1.0.0` | 2-3 weeks |
| **P5** | OSS readiness — README, companions, CNCF criteria, ADR archive. Required for OSS publication. | `v1.0.0` → `v1.1.0` | 1-2 weeks |

### §1.3 Labels (seeded by `seed-github-issues.ts`)

`area:foundation`, `area:agent-core`, `area:rca-codefix`, `area:protocols`,
`area:runtime`, `area:policy-auth`, `area:memory`, `area:artifacts`,
`area:certification`, `area:sdk`, `area:tests`, `area:ci`, `area:supply-chain`,
`area:observability`, `area:docs`, `area:oss-template`, `area:sandbox`,
`type:feature`, `type:security`, `type:upgrade`, `type:refactor`, `type:docs`,
`type:tech-debt`, `type:infra`, `priority:p0..p5`, `severity:critical|high|medium|low`,
`milestone:v0.1.0|v0.2.0|v1.0.0|v1.1.0`.

### §1.4 Acceptance pattern

Every acceptance is one of:

| Pattern | Example |
|---|---|
| `npm run X` exit 0 | `npm run lint -- --max-warnings=0` exit 0 |
| Vitest contract test passes | `tests/contract/jsdocCoverage.test.ts` passes |
| Workflow green on `main` | `.github/workflows/release.yml` green |
| Artifact present | `etc/api-report.md` exists with zero pending diffs |
| Mechanical invariant | every commit on `main` since last tag passes commitlint |

Acceptance is never "code review approves" — it is always machine-verifiable.

---

## §2. Statistics summary

| Group | Count | Cumulative LOC budget¹ | Calendar budget² |
|---|--:|--:|--:|
| **P0** — foundation & security base | 8 | ~600 | 3 days |
| **P1** — foundation layers | 12 | ~3 500 | 2 weeks |
| **P2** — core capabilities & hardening | 29 | ~12 000 | 5 weeks |
| **P3** — quality, tests, contract enforcement | 35 | ~9 500 | 4 weeks |
| **P4** — DevOps, workflows, deployment | 20 | ~6 500 | 3 weeks |
| **P5** — OSS readiness & docs | 20 | ~3 500 | 2 weeks |
| **TOTAL** | **124** | **~35 600** | **~19 weeks (1 eng) / 7 weeks (3 eng parallel)** |

> ¹ Source LOC budget includes `src/`, `tests/`, `config/`, `infra/`,
> `.github/workflows/`. Excludes generated artifacts (`dist/`, `docs-site/`,
> SBOMs).
>
> ² Calendar estimates extend §7.2's 24-day spine with the post-§7 tasks added
> by §10–§15 (security hardening, contract tests, OSS readiness, full ops
> surface).

### §2.1 Critical-path lane (single engineer)

```
P0-01 → P0-02 → P0-03 → P0-04 → P0-05..08
       ↓
P1-01 → P1-04 → P1-06 → P1-09 → P1-10 → P1-12
       ↓                              ↓
P2-01..03 → P2-04..06 → P2-07..09 → P2-10..12
                                     ↓
P3-01..05 (in parallel with P2 tail)
                                     ↓
P4-01..14
                                     ↓
P5-01..20
```

### §2.2 Three-engineer parallelization

After **P0-08**, three engineers split:

- **Engineer A (foundation/agent):** P1-01..06, then P2-01..12.
- **Engineer B (security/policy):** P1-07, P2-13..29 (security hardening).
- **Engineer C (quality/devops/docs):** P1-08..12, P3-*, P4-*, P5-*.

---

## §3. Quick navigation — by area

| Area | Issues |
|---|---|
| **Repo scaffold** | P0-01, P0-02, P1-09, P1-10, P1-12 |
| **Agent core (domain/application)** | P1-01..06, P2-04, P2-05, P2-08 |
| **Adapters / sandbox** | P2-01, P2-17, P2-22 |
| **Memory / artifacts** | P2-02, P2-03, P2-15, P2-21, P2-28 |
| **Protocols / controllers** | P2-06, P2-07, P2-16, P2-23, P2-29 |
| **Runtime / policy / auth** | P2-08, P2-09, P2-13, P2-14, P2-19, P2-24, P2-25 |
| **RCA-codefix end-to-end** | P2-05, P2-17, P2-18, P2-20, P2-22 |
| **SDK + scripts** | P2-10, P2-11 |
| **Tests (UT/E2E/A2A/eval)** | P3-11..25 |
| **Contract enforcement** | P3-01..10, P3-26..28 |
| **CI workflows** | P4-01..12, P3-34..35 |
| **Deployment (CDK/ECS/Bedrock)** | P4-11, P4-12, P4-14 |
| **Supply chain (SBOM/Cosign/Trivy)** | P0-08, P4-07..09, P4-15, P4-16 |
| **README + OSS companions** | P5-01..11 |
| **ADR + docs catalog** | P5-12..16, P5-18 |
| **Version upgrades (§14 C-1..C-12)** | P0-02 (C-1), P1-07 (C-2), P1-08 (C-4..6), P1-11 (C-3), P3-29 (C-11), P3-30 (C-12), P3-31 (C-9), P3-32 (C-7), P0-08 (C-10), P3-08 (C-8 indirectly) |
| **Security findings (§10.5 #1..#17)** | P2-13..23, P2-24..29 |

---

## §4. Priority-ordered backlog

> Format per issue: **`ID — Title`** | priority | milestone | owner-layer / area | depends-on | plan refs | mechanical acceptance.

### P0 — Critical-path foundation & security base (must ship first)

| ID | Title | Mil. | Area | Deps | Plan refs | Mechanical acceptance |
|---|---|---|---|---|---|---|
| **P0-01** | Repo scaffold (`package.json`, `tsconfig.json`, `eslint.config.mjs`, `.prettierrc.json`, `.dependency-cruiser.cjs`, `vitest.config.ts`, `.gitignore`, `src/index.ts` placeholder) | v0.1.0-alpha.1 | foundation | — | §7-P0, §11.5, §14.9 | `npm ci && npm run check` exit 0 on empty `src/` |
| **P0-02** | Pin Node 22.14.0 LTS in `engines.node`, Dockerfile base `node:22.14-alpine3.20`, `setup-node@v4 node-version: 22.14.0` everywhere (resolves **C-1**) | v0.1.0-alpha.1 | foundation/supply-chain | P0-01 | §14.2 C-1, §14.11 | `pkgVersionFreshness` test asserts `engines.node ≥ 22.14.0`; no `node:20*` reference in repo |
| **P0-03** | husky v9 + lint-staged v16 hooks: `.husky/pre-commit`, `.husky/commit-msg`, `.husky/pre-push` checked in with recorded SHA-256 in `tests/fixtures/husky-hashes.json` | v0.1.0-alpha.1 | foundation/quality | P0-01 | §15.5.2, §15.5.3, §15.8.3 | `tests/contract/preCommitHooksHash.test.ts` passes |
| **P0-04** | Strict ESLint 10 flat config (`eslint.config.mjs`) — `tseslint.configs.strictTypeChecked` + 14 plugins + zero-warnings policy | v0.1.0-alpha.1 | foundation/quality | P0-01 | §15.6.1, §15.6.2 | `npm run lint -- --max-warnings=0` exit 0 |
| **P0-05** | `SECURITY.md` (vuln reporting + GPG key + 72 h triage SLA) + `.github/CODEOWNERS` + `.github/PULL_REQUEST_TEMPLATE.md` (resolves D-1, S-SC-3) | v0.1.0-alpha.1 | docs/security | — | §10.4 D-1, §15.7.6, §10.5 #18 | `tests/contract/readmeShape.test.ts` companion-files block passes |
| **P0-06** | `gitleaks.toml` checked in + `gitleaks protect --staged` in `.husky/pre-commit` + GitHub push-protection enabled (S-SC-3) | v0.1.0-alpha.1 | security | P0-03 | §15.5.4, §10.5 #13 | `gitleaks` runs on every commit; CI fails on detected secret |
| **P0-07** | GitHub Repository Rulesets on `main`: required status checks, "Require signed commits", "Require linear history", "Restrict deletions", CODEOWNERS review (S-SC-5, S-AU-1 partial) | v0.1.0-alpha.1 | ci/security | P0-04, P0-05 | §15.5.6, §10.5 #14 | `gh api repos/Agentic-IT-Operations-RnD/va-op-alpha-ts/rulesets` shows all 4 rules active on `main` |
| **P0-08** | Pin `aquasecurity/trivy-action` and **all** GHA actions by full 40-char SHA; allow-list in `.github/dependabot.yml`; `setup-trivy@0.2.6` + Trivy `0.69.3` (resolves **C-10**) | v0.1.0-alpha.1 | ci/security/supply-chain | P0-01 | §14.2 C-10, §14.8, §12.6.2 | `pkgVersionFreshness` SHA-pinning regex test passes for every workflow |

#### P0 — TypeScript clean-code & structure sweep (`TS-P0-01..24`)

> Sourced from [`docs/architecture/ts-clean-code-p0-tickets.md`](docs/architecture/ts-clean-code-p0-tickets.md).
> Bodies (Why / What / How / Coding standards / Mechanical acceptance / DoD / Out of scope) live in that
> spec doc. Seeded by `scripts/seedTsCleanCodeTickets.ts` (NOT `seed-github-issues.ts`).
> Tracked under epic `TS-EPIC-01` (label `epic:typescript-clean-code`).

| ID | Title | Mil. | Area | Deps | Plan refs | Mechanical acceptance |
|---|---|---|---|---|---|---|
| **TS-P0-01** | Brand every enterprise ID at every layer boundary | v0.1.0-alpha.1 | foundation | — | [ts-p0-01](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-01-brand-every-enterprise-id-at-every-layer-boundary) | `tests/contract/identifiers/brandsApplied.test.ts` passes |
| **TS-P0-02** | Add `assertNever` helper and adopt across discriminated-union consumers | v0.1.0-alpha.1 | foundation | TS-P0-01 | [ts-p0-02](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-02-add-assertnever-helper-and-adopt-across-discriminated-union-consumers) | `tests/contract/exhaustivenessPattern.test.ts` passes |
| **TS-P0-03** | Eliminate `as unknown as` and `Record<string, unknown>` casts in SDK | v0.1.0-alpha.1 | sdk | TS-P0-01 | [ts-p0-03](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-03-eliminate-as-unknown-as-and-recordstring-unknown-cast-pattern-in-the-sdk) | `tests/contract/sdk/noUnsafeCasts.test.ts` passes |
| **TS-P0-04** | Adopt `Result<T, E>` for expected failures (verifyBearerToken, RcaCodefixService, validateRcaGeneratedPatch, loadContractBundle, loadManifestBundle) | v0.1.0-alpha.1 | foundation | TS-P0-01 | [ts-p0-04](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-04-adopt-resultt-e-discriminated-union-for-expected-failures) | `tests/contract/result/migratedSurfaces.test.ts` passes |
| **TS-P0-05** | Normalize the domain-error hierarchy (`DomainErrorBase` + readonly `code`) | v0.1.0-alpha.1 | foundation | TS-P0-04 | [ts-p0-05](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-05-normalize-the-domain-error-hierarchy) | `tests/contract/errors/codeDiscriminator.test.ts` passes |
| **TS-P0-06** | Centralize env config in `src/runtime/runtimeConfig/` module | v0.1.0-alpha.1 | runtime | — | [ts-p0-06](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-06-centralize-env-config-in-a-single-typed-runtime-config-module) | `tests/contract/runtimeConfig/noEnvLeakage.test.ts` passes |
| **TS-P0-07** | Apply Zod schema parse at every config-bundle load boundary | v0.1.0-alpha.1 | foundation | TS-P0-04, TS-P0-05 | [ts-p0-07](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-07-apply-zod-schema-parse-at-every-config-bundle-load-boundary) | `tests/contract/configs/manifest.parse.test.ts` passes |
| **TS-P0-08** | Wire real JSON-RPC dispatch behind `/jsonrpc` with per-method registry | v0.1.0-alpha.1 | protocols | TS-P0-04, TS-P0-11 | [ts-p0-08](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-08-wire-real-json-rpc-dispatch-behind-jsonrpc) | `tests/e2e/jsonRpc.e2e.test.ts` passes |
| **TS-P0-09** | Validate AWS Bedrock + SQLite output at trust boundaries (Zod) | v0.1.0-alpha.1 | adapters | TS-P0-05 | [ts-p0-09](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-09-validate-aws-bedrock-sqlite-output-at-trust-boundaries) | `tests/contract/runtime/agentcoreApp.parse.test.ts` passes |
| **TS-P0-10** | Plumb `AbortSignal` through every adapter and SDK method | v0.1.0-alpha.1 | adapters | — | [ts-p0-10](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-10-plumb-abortsignal-through-every-adapter-and-sdk-method) | `tests/contract/ports/abortSignalPropagation.test.ts` passes |
| **TS-P0-11** | Replace `Promise.all` over JSON-RPC batch with `Promise.allSettled` | v0.1.0-alpha.1 | protocols | — | [ts-p0-11](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-11-replace-promiseall-over-json-rpc-batch-with-promiseallsettled) | `tests/contract/protocols/jsonRpcBatch.test.ts` passes |
| **TS-P0-12** | Replace silent SQLite-fallback `catch` with structured warn + metric | v0.1.0-alpha.1 | memory | TS-P0-14 | [ts-p0-12](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-12-replace-silent-sqlite-fallback-catch-with-structured-warn-metric) | `tests/integration/memory/sqliteFallback.integration.test.ts` passes |
| **TS-P0-13** | Replace raw `error.message` JSON-RPC mapping with safe catalog | v0.1.0-alpha.1 | protocols | TS-P0-05, TS-P0-14 | [ts-p0-13](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-13-replace-raw-errormessage-json-rpc-mapping-with-a-safe-catalog) | `tests/contract/protocols/errorCatalog.test.ts` passes |
| **TS-P0-14** | Add Fastify `setErrorHandler` + correlation ID + redaction | v0.1.0-alpha.1 | runtime | — | [ts-p0-14](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-14-add-fastify-seterrorhandler-correlation-id-propagation) | `tests/integration/runtime/errorHandler.integration.test.ts` passes |
| **TS-P0-15** | Run prompt-injection scanner on memory write + fail-closed | v0.1.0-alpha.1 | memory/policy-auth | — | [ts-p0-15](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-15-run-prompt-injection-scanner-on-memory-write-fail-closed) | `tests/integration/memory/promptInjectionWriteScan.integration.test.ts` passes |
| **TS-P0-16** | Run artifact scanner pipeline inside `LocalObjectArtifactAdapter.write` | v0.1.0-alpha.1 | artifacts | — | [ts-p0-16](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-16-run-artifact-scanner-pipeline-inside-localobjectartifactadapterwrite) | `tests/integration/artifacts/writeScanner.integration.test.ts` passes |
| **TS-P0-17** | Stop returning the full `agentCard` on bearer-header presence | v0.1.0-alpha.1 | runtime/policy-auth | TS-P0-04 | [ts-p0-17](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-17-stop-returning-the-full-agentcard-on-bearer-header-presence) | `tests/integration/runtime/agentCardAuth.integration.test.ts` passes |
| **TS-P0-18** | `Idempotency-Key` support on `tasks/create`, `rca_codefix_*`, MCP `tools/call`, `approvePr` | v0.1.0-alpha.1 | policy-auth | TS-P0-22 | [ts-p0-18](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-18-add-idempotency-key-support-across-the-public-surface) | `tests/contract/policy/idempotencyTenantIsolation.test.ts` passes |
| **TS-P0-19** | Replace 18× `export *` in `src/index.ts` with explicit named exports | v0.1.0-alpha.1 | sdk/foundation | — | [ts-p0-19](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-19-replace-18-export-in-srcindexts-with-explicit-named-exports) | `tests/contract/index/noExportStar.test.ts` passes |
| **TS-P0-20** | Apply modular folder contract to monolithic barrels (`adapters/`, `policy/`, `memory/`, `protocols/`) | v0.1.0-alpha.1 | foundation | — | [ts-p0-20](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-20-apply-modular-folder-contract-to-monolithic-barrels) | `tests/contract/structure/modularFolderContract.test.ts` passes |
| **TS-P0-21** | Per-port shape contract tests + auto-derived port freeze list | v0.1.0-alpha.1 | tests | — | [ts-p0-21](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-21-per-port-shape-contract-tests-auto-derived-port-freeze-list) | `tests/contract/ports/coverage.test.ts` passes |
| **TS-P0-22** | Migrate property tests to real `fast-check` runs (idempotency, canonical-JSON, brands, every Zod schema) | v0.1.0-alpha.1 | tests | TS-P0-01 | [ts-p0-22](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-22-migrate-property-tests-to-real-fast-check-runs) | `npm run test:property` ≥ 1000 runs/property |
| **TS-P0-23** | Add real e2e HTTP JSON-RPC + MCP tests | v0.1.0-alpha.1 | tests | TS-P0-08 | [ts-p0-23](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-23-add-real-e2e-http-json-rpc-mcp-tests) | `npm run test:e2e` includes new files |
| **TS-P0-24** | Architecture-parity contract test (ESLint zones ↔ dependency-cruiser) | v0.1.0-alpha.1 | tests | — | [ts-p0-24](docs/architecture/ts-clean-code-p0-tickets.md#ts-p0-24-architecture-parity-contract-test-eslint-zones-dependency-cruiser) | `tests/contract/architectureParity.test.ts` passes |

#### P0 — Enterprise agent capability sweep (`TS-CAP-P0-01..20`)

> Sourced from [`docs/architecture/ts-agent-capability-p0-tickets.md`](docs/architecture/ts-agent-capability-p0-tickets.md).
> Capability picks are grounded in six parallel Perplexity deep-research sessions
> (see plan §10 of `/Users/itayn/.cursor/plans/ts_clean-code_p0_issues_61a405e3.plan.md`).
> All carry the additional label `capability:agent-platform`.
> Tracked under epic `TS-EPIC-01` (label `epic:typescript-clean-code`).

| ID | Title | Mil. | Area | Deps | Plan refs | Mechanical acceptance |
|---|---|---|---|---|---|---|
| **TS-CAP-P0-01** | Adopt Vercel AI SDK v5 as the canonical model gateway (port + 3 adapters) | v0.1.0-alpha.1 | runtime/adapters | TS-P0-04, TS-P0-10 | [ts-cap-p0-01](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-01-adopt-vercel-ai-sdk-v5-as-the-canonical-model-gateway) | `tests/contract/ports/modelGateway.shape.test.ts` passes |
| **TS-CAP-P0-02** | LangGraph.js for explicit state-graph orchestration (with SQLite checkpointer) | v0.1.0-alpha.1 | orchestration | TS-CAP-P0-01 | [ts-cap-p0-02](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-02-langgraphjs-for-explicit-state-graph-orchestration) | `tests/integration/orchestration/rcaCodefix.graph.integration.test.ts` passes |
| **TS-CAP-P0-03** | Optional Temporal SDK adapter for durable execution (namespace-per-tenant) | v0.1.0-alpha.1 | runtime/orchestration | TS-CAP-P0-02 | [ts-cap-p0-03](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-03-optional-temporal-sdk-adapter-for-durable-execution) | `tests/integration/orchestration/temporal.integration.test.ts` passes |
| **TS-CAP-P0-04** | Pluggable reasoning strategies (ReAct, Plan-Execute, ToT, Self-Consistency) | v0.1.0-alpha.1 | application | TS-CAP-P0-01 | [ts-cap-p0-04](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-04-pluggable-reasoning-strategies) | `tests/contract/ports/reasoningStrategy.shape.test.ts` passes |
| **TS-CAP-P0-05** | Reflection / self-critique / verification loop (mandatory before patch validation) | v0.1.0-alpha.1 | application | TS-CAP-P0-01, TS-CAP-P0-04 | [ts-cap-p0-05](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-05-reflection--self-critique--verification-loop) | `tests/integration/application/rcaCodefix.reflection.integration.test.ts` passes |
| **TS-CAP-P0-06** | OpenTelemetry GenAI semantic conventions (`gen_ai.*` + W3C `traceparent` across MCP/A2A/JSON-RPC) | v0.1.0-alpha.1 | observability/runtime | TS-P0-06 | [ts-cap-p0-06](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-06-opentelemetry-genai-semantic-conventions) | `tests/integration/runtime/traceparent.integration.test.ts` passes |
| **TS-CAP-P0-07** | LangSmith / Langfuse / Braintrust trace-export adapter (default = LangSmith) | v0.1.0-alpha.1 | observability | TS-CAP-P0-06 | [ts-cap-p0-07](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-07-langsmith--langfuse--braintrust-trace-export) | `tests/contract/adapters/traceExporter.contract.test.ts` passes |
| **TS-CAP-P0-08** | Three minimum eval suites (Static Golden, Production Trajectory, Pairwise Variant) via `@mastra/evals` | v0.1.0-alpha.1 | tests/observability | TS-CAP-P0-07 | [ts-cap-p0-08](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-08-three-minimum-eval-suites-in-testseval) | `npm run test:eval:golden` / `:trajectory` / `:pairwise` exit 0 |
| **TS-CAP-P0-09** | Four-tier memory architecture (working / episodic / semantic / procedural + per-tenant isolation + GDPR cascade-erase) | v0.1.0-alpha.1 | memory/policy-auth | TS-P0-01, TS-P0-09 | [ts-cap-p0-09](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-09-four-tier-memory-architecture) | `tests/contract/memory/eraseTenant.test.ts` passes |
| **TS-CAP-P0-10** | Hybrid retrieval (BM25 + dense via RRF + Cohere reranker) + LLM/tool-call cache | v0.1.0-alpha.1 | memory/adapters | TS-CAP-P0-09 | [ts-cap-p0-10](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-10-hybrid-retrieval--caching) | `tests/integration/memory/hybridRetrieval.integration.test.ts` passes |
| **TS-CAP-P0-11** | AST + repo manipulation foundation (`web-tree-sitter`, `@ast-grep/napi`, `ts-morph`, `simple-git`) | v0.1.0-alpha.1 | rca-codefix | TS-P0-10 | [ts-cap-p0-11](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-11-ast--repo-manipulation-foundation) | `tests/integration/codeFix/patchGenerator.golden.integration.test.ts` passes |
| **TS-CAP-P0-12** | Sandboxed patch execution (`@e2b/sdk` + `testcontainers` + Firecracker AgentCore Runtime) | v0.1.0-alpha.1 | sandbox/adapters | TS-P0-10 | [ts-cap-p0-12](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-12-sandboxed-patch-execution) | `tests/integration/sandbox/networkAllowList.integration.test.ts` passes |
| **TS-CAP-P0-13** | SWE-Bench-Lite local eval target (≥ 30% resolve-rate gate, ratchet upward) | v0.1.0-alpha.1 | tests/rca-codefix | TS-CAP-P0-11, TS-CAP-P0-12 | [ts-cap-p0-13](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-13-swe-bench-lite-local-eval-target) | `npm run test:eval:swe-bench` exits 0 |
| **TS-CAP-P0-14** | Prompt-injection defense layer (multi-adapter chain: pattern + Rebuff + Bedrock Guardrails; fail-closed) | v0.1.0-alpha.1 | policy-auth/adapters | TS-P0-15 | [ts-cap-p0-14](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-14-prompt-injection-defense-layer-multi-adapter-fail-closed) | `tests/integration/policy/promptInjection.failClosed.integration.test.ts` passes |
| **TS-CAP-P0-15** | Policy engine for tool authorization (`@open-policy-agent/opa-wasm` default; Cedar / Casbin alternatives) | v0.1.0-alpha.1 | policy-auth | — | [ts-cap-p0-15](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-15-policy-engine-for-tool-authorization-opa--cedar) | `tests/integration/policy/policyEngine.opa.integration.test.ts` passes |
| **TS-CAP-P0-16** | Tamper-evident audit logs (`@sigstore/sign` + hash chain) | v0.1.0-alpha.1 | supply-chain/observability | — | [ts-cap-p0-16](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-16-tamper-evident-audit-logs-sigstore--hash-chain) | `tests/integration/audit/hashChain.integration.test.ts` passes |
| **TS-CAP-P0-17** | MCP 2025-06-18 server (full spec: tools/resources/prompts/sampling/roots/elicitation/completion) | v0.1.0-alpha.1 | protocols | TS-P0-08 | [ts-cap-p0-17](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-17-mcp-2025-06-18-server-full-spec) | `tests/contract/mcpSpecConformance.test.ts` passes |
| **TS-CAP-P0-18** | A2A v0.5+ server with signed agent cards (`agent.json` JWS via `jose`) | v0.1.0-alpha.1 | protocols/policy-auth | TS-P0-17 | [ts-cap-p0-18](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-18-a2a-v05-server-with-signed-agent-cards) | `tests/integration/a2a/signedAgentCard.integration.test.ts` passes |
| **TS-CAP-P0-19** | OpenAPI 3.1 emitter from Zod schemas (`@anatine/zod-openapi`) | v0.1.0-alpha.1 | docs/protocols | TS-P0-08 | [ts-cap-p0-19](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-19-openapi-31-emitter-from-zod-schemas) | `npm run docs:openapi-lint` exits 0 |
| **TS-CAP-P0-20** | Type-safe SDK client generation from OpenAPI (`openapi-typescript`); replaces hand-written `as unknown as` casts | v0.1.0-alpha.1 | sdk | TS-P0-03, TS-CAP-P0-19 | [ts-cap-p0-20](docs/architecture/ts-agent-capability-p0-tickets.md#ts-cap-p0-20-type-safe-sdk-client-generation-from-openapi) | `npm run sdk:generate && git diff --exit-code src/sdk/generated/` exits 0 |

### P1 — Foundation layers, schemas, ports (build the spine)

| ID | Title | Mil. | Area | Deps | Plan refs | Mechanical acceptance |
|---|---|---|---|---|---|---|
| **P1-01** | `config/*.yaml` (10 files verbatim from Python) + `src/configs/{schemas,manifest}.ts` (Zod schemas + loader + content-hash fingerprint) | v0.1.0-alpha.2 | configs | P0-* | §4.1, §7-P1 | `loadConfigBundleRegistry()` produces deterministic content hash; unit tests pass |
| **P1-02** | `schemas/*.json` (3 files verbatim) + `src/schemas/a2a.ts` JSON-RPC helpers | v0.1.0-alpha.2 | schemas | P1-01 | §4.7, §7-P1 | `schemas/agentCard.schema.json` validates Python fixture byte-for-byte |
| **P1-03** | `vertical-agent/*.md` (8 contract markdown files verbatim) + `src/application/contracts.ts` loader | v0.1.0-alpha.2 | contracts | P1-01 | §4.2, §7-P1 | `loadContractBundle()` rejects when any of 8 files missing; unit tests pass |
| **P1-04** | `src/domain/index.ts` stub + `src/ports/{tasks,tools,llmProvider}.ts` (initial 3 ports) + dependency-cruiser hexagonal-boundary rules | v0.1.0-alpha.2 | domain/ports | P1-01 | §4.4, §7-P2, §15.6.3 | `npm run boundaries` reports 0 errors; deliberate violation fails the gate |
| **P1-05** | Six new ports: `Clock`, `IdGenerator`, `RateLimiter`, `Outbox`, `CircuitBreaker`, `Notifier`, `PiiRedactor`, `AuditSink` (G-AP-1, G-RT-7, G-AD-1/3/4) | v0.1.0-alpha.2 | ports | P1-04 | §10.5 #19, §4.4 | each port file checked in, tests assert interface stability |
| **P1-06** | TypeScript 6.0.3 upgrade — `tsconfig.json` `"module": "nodenext"`, audit `@ts-expect-error` blocks, `--noUncheckedSideEffectImports true` (default) (**C-2**) | v0.1.0-alpha.2 | foundation | P0-01 | §14.2 C-2, §14.5 | `npm run typecheck` clean against TS 6.0.3 |
| **P1-07** | Zod 4 GA upgrade — replace `errorMap`/`invalid_type_error`/`required_error` with `error`; replace `z.string().nonempty()` → `.min(1)`; run `zod-codemod` (**C-5**) | v0.1.0-alpha.2 | schemas/quality | P1-01, P1-02, P1-06 | §14.2 C-5, §14.3 | `npm run typecheck` and `npm run test:unit` pass against `zod@^4.4.0` |
| **P1-08** | Pino 10 + Undici 8 + better-sqlite3 12 upgrade trio (**C-4 + C-6 + C-7**) | v0.1.0-alpha.2 | runtime/observability | P0-02, P1-06 | §14.2 C-4/6/7, §14.3 | `pino-pretty` v13 in dev; `undici` HTTP probes pass on Node 22.19+; `better-sqlite3` v12 binary loads on Node 22 |
| **P1-09** | Path aliases (`@/`, `@application/`, `@ports/`, `@adapters/`, `@runtime/`, `@protocols/`, `@controllers/`, `@policy/`, `@memory/`, `@artifacts/`, `@schemas/`, `@configs/`, `@sdk/`) in `tsconfig.json` + `tsc-alias` post-build | v0.1.0-alpha.3 | foundation | P0-01, P1-06 | §11.3 | `npm run build` produces dist with rewritten aliases; runtime `import` works |
| **P1-10** | Per-feature module pattern enforced — every feature folder has `*.types.ts`, `*.constants.ts`, `*.errors.ts`, `*.zod.ts`, `*.service.ts`, `*.controller.ts`, `*.fixture.ts`, `__tests__/` | v0.1.0-alpha.3 | foundation | P1-04 | §11.4, §11.11 | `tests/contract/repoShape.test.ts` directory-shape contract passes |
| **P1-11** | Vitest 4 workspace migration — replace `defineWorkspace([...])` with inline `test.workspace`, upgrade `@vitest/coverage-v8` + `@vitest/ui` + `@stryker-mutator/vitest-runner` (**C-3**) | v0.1.0-alpha.3 | tests | P0-01, P1-06 | §14.2 C-3, §13.2, §14.4 | `npm run test` and `npm run test:coverage` pass on Vitest 4.1.5 |
| **P1-12** | Refined repository tree from §11.5 implemented — `src/{configs,schemas,domain,ports,application,adapters,runtime,protocols,controllers,policy,memory,artifacts,certification,sdk}/` skeleton | v0.1.0-alpha.3 | foundation | P1-04, P1-09, P1-10 | §11.5, §11.11 | every directory exists, `tests/contract/repoShape.test.ts` passes |

### P2 — Core capabilities & security hardening (build the agent)

| ID | Title | Mil. | Area | Deps | Plan refs | Mechanical acceptance |
|---|---|---|---|---|---|---|
| **P2-01** | Adapters layer — `LocalDevSandboxLifecycle`, `DeterministicCodeAgentAdapter`, `CursorCliCodeAgentAdapter`, `LocalObjectArtifactAdapter` | v0.2.0-beta.1 | adapters/sandbox | P1-04, P1-05 | §4.5, §7-P3 | unit tests cover all adapters at ≥ 80 % line coverage |
| **P2-02** | Memory layer — 5 tiers (working, episodic, semantic, procedural, registry) + `LocalSqliteMemoryAdapter` + `src/memory/sql/v1MemoryRecords.sql` | v0.2.0-beta.1 | memory | P1-04, P1-08 | §4.11, §7-P3 | round-trip write→read→compact→retrieve works on the seeded fixture |
| **P2-03** | Artifacts layer — `ArtifactScannerPipeline`, `LocalObjectArtifactAdapter` with WORM, audit-bucket adapter | v0.2.0-beta.1 | artifacts | P1-04 | §4.12, §7-P3 | scanner pipeline rejects oversized/forbidden-mime/known-bad inputs; unit tests pass |
| **P2-04** | Application layer — `auth`, `models`, `invocation`, `tasks`, `agentCard`, `agentApi` modules | v0.2.0-beta.1 | application | P1-04, P2-01..03 | §4.6, §7-P4 | `verifyBearerToken` passes Python fixed-vector test; `buildAgentCard` byte-identical to Python fixture |
| **P2-05** | RCA-codefix application module (`src/application/rcaCodefix.ts`) — `start` → `status` → `artifacts` → `approve_pr` round-trip with in-memory adapters | v0.2.0-beta.1 | application/rca | P2-01, P2-04 | §4.13, §7-P4, §7-P7 | E2E happy-path test passes on seeded scenario |
| **P2-06** | Protocols — `src/protocols/{a2a,rest,mcp}.ts` (wire-format helpers), `A2A_METHODS` registry, `TaskState` enum, MCP tool registry | v0.2.0-beta.1 | protocols | P1-02, P1-04 | §4.7, §7-P5 | A2A method list and MCP tool list match Python fixtures byte-for-byte |
| **P2-07** | Controllers — `src/controllers/http/a2a.ts` (HTTP A2A JSON-RPC) + `src/controllers/mcp.ts` (MCP JSON-RPC) | v0.2.0-beta.2 | controllers | P2-06 | §4.8, §7-P5..6 | `tests/contract/a2aJsonRpcServer.test.ts` and `mcpJsonRpcServer.test.ts` pass |
| **P2-08** | Runtime — `health`, `errors`, `events`, `fsm`, `router`, `flow`, `orchestrator`, `tracing`, `app` (Fastify factory) | v0.2.0-beta.2 | runtime | P2-04, P2-07 | §4.9, §7-P6 | `curl http://localhost:3000/health` returns `{ runtime_ready: false, bundleHash, ... }`; contract tests pass |
| **P2-09** | Policy — `auth`, `chain`, `guardrails` (`Action` enum, `Principal`, `authorize`, `LayeredGuardrailChain`) | v0.2.0-beta.2 | policy | P2-04, P2-08 | §4.10, §7-P6 | guardrail-chain unit tests pass; deny tests assert correct `Action` mapping |
| **P2-10** | SDK — `src/sdk/client.ts` `VerticalAgentClient` covering all A2A methods + REST routes | v0.2.0-beta.3 | sdk | P2-07, P2-08 | §4.20, §7-P9 | `tsx scripts/helloItworld.ts` round-trips against local server |
| **P2-11** | Scripts — 9 scripts from §4.21 (`helloItworld`, `certifyLocal`, `certifyContracts`, `certifyAgentCard`, `certifyMcp`, `certifyRcaCodefix`, `certifyEngineering`, `certifyFullflow`, `certifyAll`) | v0.2.0-beta.3 | sdk/certification | P2-10 | §4.21, §7-P9 | each script exits 0 on the seeded fixture |
| **P2-12** | AgentCore optional wrapper — `src/runtime/agentcoreApp.ts` works behind `npm install --omit=optional`; throws typed `AgentCoreUnavailableError` when `@aws-sdk/*` missing | v1.0.0 | runtime/aws | P2-08, P1-08 | §4.9, §7-P10 | unit test confirms typed error on missing SDK; integration test confirms function when present |
| **P2-13** | Hash-chained `AuditSinkPort` wired into every `authorize`, every FSM state-change, every artifact write (X-1 + S-RT-7 + S-AU-7 + S-RCA-6 + S-M-8) | v1.0.0 | policy/audit | P1-05, P2-09 | §10.5 #1, §4.10 | unit test injects 100 events and asserts hash-chain unbroken; tampering breaks the chain |
| **P2-14** | Single tenant-id source-of-truth (X-2 + S-AU-3 + S-M-6 + S-AR-2) — SQL `CHECK` constraint, path canonicalisation, `Principal.tenantId === ResourceRef.tenantId` enforcement | v1.0.0 | application/memory/artifacts | P2-04, P2-02, P2-03 | §10.5 #2, §4.6 | tenant-isolation contract test (`tests/contract/tenantIsolation.test.ts`) passes |
| **P2-15** | `PiiRedactorPort` consumed at memory compaction, log redact, RCA artifact write (X-3 + S-M-11 + S-RCA-18) | v1.0.0 | memory/observability/rca | P1-05, P2-02 | §10.5 #3 | redactor unit tests cover ~20 patterns + Shannon-entropy fallback; memory/log/rca paths verified |
| **P2-16** | Out-of-band approval-token HMAC for MCP tool calls — never trust `args.approved=true` (S-CT-MCP-1 + S-AU-5 + S-RCA-5) | v1.0.0 | controllers/policy | P2-07, P2-09 | §10.5 #4 | replay test asserts second use of same token rejected; missing HMAC rejected |
| **P2-17** | Sandbox UID drop + jail dir + `simple-git` (no shell-out) for `LocalDevSandboxLifecycle` (S-AD-2 + S-RCA-1 + S-RCA-16) | v1.0.0 | adapters/sandbox/rca | P2-01 | §10.5 #5 | sandbox-escape negative tests pass; no `child_process.exec*` in adapters |
| **P2-18** | Patch redaction (X-3 reuse) + dependency allow-list / signature check on RCA-generated patches (S-RCA-2 + S-RCA-3) | v1.0.0 | rca | P2-15, P2-17 | §10.5 #6 | patch generator rejects unsigned dep additions; redacts secrets in diffs |
| **P2-19** | `BlastRadiusCap` per `Action`; deny-list paths; cost / time / file caps (S-RCA-10 + X-5 + S-AU-4) | v1.0.0 | policy/rca | P2-09 | §10.5 #7 | guardrail enforces 10 caps; unit tests for each cap |
| **P2-20** | RCA branch-protection compliance check + provenance attestation in patch artifact + `requiresHumanApproval` invariant on `CodeAgentPort` (S-RCA-4 + S-RCA-13 + S-RCA-15) | v1.0.0 | rca/ci | P2-05, P2-18 | §10.5 #15 | provenance-verify GHA workflow runs on every RCA-generated PR; missing attestation fails the merge |
| **P2-21** | Expanded secret-regex set (~20 patterns) + Shannon-entropy fallback in memory + artifacts (S-M-4 + S-M-5) | v1.0.0 | memory/artifacts/security | P2-15 | §10.5 #9, §4.11, §4.12 | redactor catches AKIA, ASIA, ghp_, gho_, JWT, OpenAI sk-, Anthropic, Bearer, etc. |
| **P2-22** | ClamAV + archive-bomb + YARA layered scan in `ArtifactScannerPipeline` (S-AR-1) | v1.0.0 | artifacts | P2-03 | §10.5 #10, §4.12 | scanner rejects EICAR test string, zip-bomb fixture, YARA-rule-matching binary |
| **P2-23** | Two-tier agent card — public tier exposes capability IDs only; full skill / contract list requires bearer (S-PR-1, OD-17) | v1.0.0 | protocols | P2-04, P2-09 | §10.5 #12, §10.6 OD-17 | unauth `GET /.well-known/agent.json` returns minimal card; auth returns full card |
| **P2-24** | `RateLimiterPort` adapter (token-bucket per tenant) + JSON-RPC batch + depth caps (X-4 + S-M-9 + S-RT-8) | v1.0.0 | runtime/policy | P1-05, P2-08 | §10.5 #11 | load test `k6` confirms ≥ 1k req/s sustained, attacker IP throttled within 50 ms |
| **P2-25** | Body limits + `@fastify/helmet` + CORS allow-list + `/health` minimal + XFF whitelist (S-RT-1..S-RT-6 + S-PR-1) | v1.0.0 | runtime/security | P2-08 | §10.5 #12 | helmet headers present; CORS preflight rejects unknown origin; oversized body returns 413 |
| **P2-26** | `--ignore-scripts` policy in CI install + Socket.dev PR check (S-SC-12) | v1.0.0 | ci/supply-chain | P0-08 | §10.5 #13 | `npm ci --ignore-scripts` wired in `_setup-node.yml`; Socket.dev GHA app installed |
| **P2-27** | SLSA L3 provenance + audit signatures + signed-commit branch protection (S-SC-1 + S-SC-2 + S-SC-4 + S-SC-5) | v1.0.0 | supply-chain | P0-07, P0-08 | §10.5 #14 | `_provenance-verify.yml` reusable workflow exists; release artifacts carry signed provenance attestation |
| **P2-28** | Episodic-memory TTL + soft-delete + GDPR right-to-erasure API + 30-day hard-delete job (S-M-7) | v1.1.0 | memory/compliance | P2-02 | §10.5 #16, OD-12 | TTL test + soft-delete test + erasure-API test all pass |
| **P2-29** | Jailbreak-pattern scanner at retrieval + registry + bug-report ingest (S-M-1 + S-M-2 + S-CT-2 + S-RCA-7) | v1.1.0 | memory/controllers/rca/security | P2-15 | §10.5 #17 | scanner blocks DAN/STAN/jailbreak/system-prompt-leak patterns; unit tests pass |

### P3 — Quality enforcement & tests (lock the bar)

| ID | Title | Mil. | Area | Deps | Plan refs | Mechanical acceptance |
|---|---|---|---|---|---|---|
| **P3-01** | TSDoc/JSDoc enforcement — `eslint-plugin-jsdoc@62.9.0` strict block + `eslint-plugin-tsdoc@0.5.2` + 100% public-symbol coverage | v0.2.0-beta.1 | quality/docs | P0-04 | §15.3, §15.6.2 | `npm run docs:tsdoc` exit 0; `tests/contract/jsdocCoverage.test.ts` passes |
| **P3-02** | Microsoft API Extractor public-API gate — `etc/api-report.md` + `tsdoc.json` + CI job that fails on uncommitted diff | v0.2.0-beta.1 | quality/docs | P3-01 | §15.3.4 | CI step `api-extractor run --verbose` exit 0 |
| **P3-03** | TypeDoc HTML site — `treatWarningsAsErrors: true`, `validation.notDocumented: true`, `typedoc-plugin-coverage` global = 1.0 | v0.2.0-beta.2 | docs | P3-01 | §15.3.5 | `docs-site/coverage.json` reports `1.0`; site published to GitHub Pages |
| **P3-04** | Conventional Commits 1.0.0 + `commitlint@20.5.3` config (allowed types, scope-enum, DCO sign-off) | v0.1.0-alpha.2 | quality/release | P0-03 | §15.4.1, §15.4.2 | `.husky/commit-msg` rejects non-conventional commits; tests pass |
| **P3-05** | `semantic-release@25.0.3` + `.releaserc.json` + `release.yml` GHA workflow with OIDC + dual-publish (npm + ECR) | v1.0.0 | release/ci | P3-04, P0-08, P4-03 | §15.4.3, §15.4.4 | dry-run `npm run release:dryrun` produces a coherent next-version + notes |
| **P3-06** | PR-time CHANGELOG / changeset entry required gate (`pr-changelog.yml`) | v1.0.0 | release/ci | P3-04 | §15.4.5 | every `feat:`/`fix:`/`perf:` PR carries `CHANGELOG.md` or `.changeset/*.md` modification |
| **P3-07** | Pre-commit hook SHA-256 invariance contract test | v0.1.0-alpha.2 | tests | P0-03 | §15.8.3 | `tests/contract/preCommitHooksHash.test.ts` runs in default Vitest pool |
| **P3-08** | Strict ESLint profile contract test — assert all 24 required rules at `error` severity for `src/server.ts` | v0.1.0-alpha.2 | tests | P0-04 | §15.8.4 | `tests/contract/eslintProfile.test.ts` passes |
| **P3-09** | README shape contract test — heading list, badge domains, mermaid block, companion files | v1.1.0 | tests | P5-01..11 | §15.8.5 | `tests/contract/readmeShape.test.ts` passes |
| **P3-10** | Release-notes presence contract test — every commit obeys Conventional Commits + DCO + `feat`/`fix` adds CHANGELOG entry | v1.0.0 | tests | P3-04, P3-06 | §15.8.2 | `tests/contract/releaseNotesPresent.test.ts` passes |
| **P3-11** | Test pyramid — 6-tier definition, `vitest.workspace.ts` declares `unit`, `contract`, `integration`, `e2e`, `eval`, `property` projects | v0.2.0-beta.1 | tests | P1-11 | §13.1, §13.2 | `npm run test` runs all 6 projects; `npm run test:unit` only runs unit project |
| **P3-12** | Per-feature test layout — every `src/*/feature/` folder owns `__tests__/<feature>.test.ts` + fixtures + mocks (`FixedClock`, `SeededIdGenerator`, `DeterministicLlmStub`) | v0.2.0-beta.1 | tests | P1-10, P3-11 | §13.3, §13.4 | `tests/contract/testFrameworkShape.test.ts` (§13.15) passes |
| **P3-13** | Property-based tests with `fast-check@4.7.0` + `@fast-check/vitest@0.4.1`; `numRuns: 100` cap in CI | v0.2.0-beta.2 | tests | P3-11 | §13.5, §14.4 | property-test suite green; runtime budget < 30 s on CI |
| **P3-14** | Snapshot policy refined — every snapshot has stable seeds, ID/time substitution, no churn in CI | v0.2.0-beta.2 | tests | P3-12 | §13.6 | snapshot-stability test (§13.6.X) passes |
| **P3-15** | Contract tests catalog — A2A JSON-RPC server, MCP JSON-RPC server, agent card, REST routes, OpenAPI conformance via Schemathesis 4.4.4 | v0.2.0-beta.2 | tests | P2-06, P2-07 | §13.7 | `npm run test:contract` exit 0; OpenAPI lint via `@stoplight/spectral-cli` exit 0 |
| **P3-16** | Integration tests — Fastify in-process server with in-memory adapters; covers ingest → fsm → orchestrator → adapter happy-path | v0.2.0-beta.3 | tests | P2-08 | §13.8 | `npm run test:integration` (vitest project) exit 0 |
| **P3-17** | E2E tests — Testcontainers `@testcontainers/{postgresql,redis,localstack}@11.14.0`; full RCA workflow against real backing services | v1.0.0 | tests | P2-05, P3-16 | §13.9 | `npm run test:e2e` exit 0; `tests/e2e/localAllLayers.test.ts` round-trip green |
| **P3-18** | A2A protocol test framework — multi-agent harness, golden envelopes, capability negotiation, conformance suite | v1.0.0 | tests/protocols | P2-06, P2-07 | §13.10 | conformance suite passes ≥ 95 % of golden envelopes |
| **P3-19** | LLM evaluation tests — `promptfoo@0.121.9` + `DeterministicLlmStub` + record/replay; Garak/PyRIT red-team automation | v1.1.0 | tests/llm | P3-15 | §13.11 | `npm run test` includes `eval` project; eval scores meet target thresholds |
| **P3-20** | Mutation tests — Stryker 9.6.1 + `@stryker-mutator/vitest-runner@9.6.1` + `@stryker-mutator/typescript-checker@9.6.1`; mutation score ≥ 75 % on core domain | v1.1.0 | tests | P3-11 | §13.12, §14.4 | `npm run test:mutation` produces report; CI fails if score < 75 % |
| **P3-21** | Chaos tests — `toxiproxy-node-client@4.1.0` injecting latency, packet-loss, network-cut on adapters; assert circuit-breaker fires | v1.1.0 | tests/runtime | P3-17 | §13.12 | `npm run test:chaos` (vitest e2e project) exit 0 |
| **P3-22** | Fuzz tests — JSON-RPC envelope, A2A message body, contract markdown parser; seeded corpus + property generators | v1.0.0 | tests/security | P3-13 | §11.6 (`test:fuzz`) | `npm run test:fuzz` exit 0; corpus regenerates nightly |
| **P3-23** | Bench tests — `tsx tests/bench/index.ts` measuring p50/p95/p99 for hot paths (auth, json-rpc parse, fsm transition) | v1.0.0 | tests/perf | P3-11 | §11.6 (`test:bench`) | bench report archived to `.artifacts/bench/`; regression > 10 % fails CI |
| **P3-24** | HelloITWorld worked examples — full E2E walkthrough from §13.13 + `scripts/helloItworld.ts` | v0.2.0-beta.3 | tests/sdk | P2-10, P2-11 | §13.13 | `tsx scripts/helloItworld.ts` exit 0 against local server |
| **P3-25** | Test framework shape contract test — asserts every feature folder has the right `__tests__/` files (§13.15) | v0.2.0-beta.3 | tests | P3-12 | §13.15 | `tests/contract/testFrameworkShape.test.ts` passes |
| **P3-26** | Repo shape contract test — directory layout matches §11.5 canonical tree | v0.1.0-alpha.3 | tests | P1-12 | §11.11 | `tests/contract/repoShape.test.ts` passes |
| **P3-27** | `pkgVersionFreshness` contract test — engines, packageManager pin, blocklist, SemVer ranges, freshness windows, override coverage, SHA-pinned actions | v1.0.0 | tests/supply-chain | P0-02, P0-08 | §14.14 | `tests/contract/pkgVersionFreshness.test.ts` passes (PR + nightly modes) |
| **P3-28** | Workflow shape contract test — every workflow uses `_setup-node`/`_aws-oidc`, every job has permissions block, SHA-pinned actions | v1.0.0 | tests/ci | P4-01, P4-02 | §12.5, §12.6 | `tests/contract/workflowShape.test.ts` passes |
| **P3-29** | Replace `eslint-plugin-vitest@0.5.4` (unmaintained) with `@vitest/eslint-plugin@1.6.16` (**C-11**) | v0.2.0-beta.1 | quality | P0-04, P1-11 | §14.2 C-11, §15.6.1 | `eslint.config.mjs` imports `@vitest/eslint-plugin`; lint stays clean |
| **P3-30** | Drop `dredd@14.1.0` from §13.7 catalog; rely on Schemathesis 4.4.4 for OpenAPI conformance (**C-12**) | v0.2.0-beta.2 | tests | P3-15 | §14.2 C-12, §13.7 | no `dredd` reference left in repo; Schemathesis covers the surface |
| **P3-31** | OpenTelemetry GenAI semconv opt-in — `OTEL_SEMCONV_STABILITY_OPT_IN=gen_ai_latest_experimental`; pin `@opentelemetry/api@^1.9.0`, `@opentelemetry/semantic-conventions@^1.40.0`, `@opentelemetry/sdk-node@^0.216.0` (**C-9**) | v1.0.0 | observability | P2-08 | §14.2 C-9 | `va_op_alpha.*` spans emit GenAI semconv attrs; integration test asserts span shape |
| **P3-32** | Validator harness — every boundary (`validate:configs`, `validate:contracts`, `validate:schemas`, `validate:fixtures`, `validate:env`) | v0.2.0-beta.2 | tests/foundation | P1-01..03 | §11.7 | `npm run validate:all` exit 0 |
| **P3-33** | Performance budget for pre-commit hooks — measure p50/p95/p99 commit times; CI fails if any commit > 25 s on Linux runner | v1.0.0 | quality | P0-03, P3-07 | §15.5.7 | bench script in `tests/bench/preCommit.bench.ts` produces stable report |
| **P3-34** | Nightly freshness audit GHA workflow — re-runs `npm view` for every direct dep, opens tracking issue when drift > 90 d patch / 180 d major | v1.0.0 | ci/supply-chain | P3-27 | §14.16 #9 | `.github/workflows/nightly.yml` runs daily; tracking issues auto-opened |
| **P3-35** | Quarterly stale-package review — S-1..S-7 from §14.10 re-evaluated each quarter, replacements tracked as RB-FUT-1..RB-FUT-7 | v1.1.0 | docs/supply-chain | P3-34 | §14.16 #10, §14.10 | `docs/supply-chain/quarterly-review-2026-Q2.md` exists; backlog rows added |

### P4 — DevOps, workflows, deployment (ship it)

| ID | Title | Mil. | Area | Deps | Plan refs | Mechanical acceptance |
|---|---|---|---|---|---|---|
| **P4-01** | 19 reusable workflows from §12.1.1: `_workflows-config`, `_setup-node`, `_aws-oidc`, `_lint-typecheck`, `_test`, `_validate`, `_policy-gates`, `_security-scans`, `_build-image`, `_sbom-attest-sign`, `_provenance-verify`, `_cdk-synth-diff`, `_cdk-deploy`, `_ecs-deploy`, `_bedrock-agentcore-deploy`, `_smoke-verify`, `_rollback`, `_image-promote`, `_audit-upload` | v1.0.0 | ci | P0-08 | §12.1.1, §12.3 | every reusable workflow file ≤ 250 lines; `tests/contract/workflowShape.test.ts` passes |
| **P4-02** | 8 entrypoint workflows: `pr.yml`, `main.yml`, `release.yml`, `rollback.yml`, `nightly.yml`, `scorecard.yml`, `codeql.yml`, `dependency-review.yml`, `policy-bundle-sync.yml` | v1.0.0 | ci | P4-01 | §12.1.1 | each entrypoint green on `main` after first deploy |
| **P4-03** | AWS OIDC trust foundation — `aws-actions/configure-aws-credentials@<sha>` + per-env IAM role + GitHub OIDC provider registered in each AWS account | v1.0.0 | ci/aws | P0-08 | §12.2 | `_aws-oidc.yml` assumes role on `dev`/`staging`/`prod` env without long-lived keys |
| **P4-04** | 3 GitHub environments — `dev`/`staging`/`prod` with required reviewers, deployment branches policy, secrets scoped per env | v1.0.0 | ci/aws | P4-03 | §12.4 | `gh api repos/.../environments` shows 3 envs with correct protection rules |
| **P4-05** | `step-security/harden-runner@<sha>` as required first step on every job (eBPF egress allow-list) | v1.0.0 | ci/security | P4-01 | §12.6.1 | every job calls harden-runner; lint test enforces it |
| **P4-06** | Allowed-actions allow-list — `.github/dependabot.yml` `allowed-actions:` block; `.github/workflows/policy-bundle-sync.yml` PRs on drift | v1.0.0 | ci/security | P0-08 | §12.6.2 | only allow-listed actions appear in workflows; CI gate enforces |
| **P4-07** | SLSA L3 build pipeline — `_build-image.yml` produces multi-arch image with reproducible build args; `actions/attest-build-provenance@v3` attestation | v1.0.0 | ci/supply-chain | P4-01 | §12.7.1, §12.7.2 | image carries SLSA v1.1 provenance attestation; `cosign verify-attestation` passes |
| **P4-08** | SBOM + sign + attest — `_sbom-attest-sign.yml` runs `cyclonedx-npm` + `syft` + `cosign sign --yes` + `cosign attest --predicate` | v1.0.0 | ci/supply-chain | P4-07 | §12.7.3 | `sbom.cdx.json` archived; image signature visible in Sigstore Rekor |
| **P4-09** | Provenance verify + image promote — `_provenance-verify.yml` + `_image-promote.yml` (build-once / deploy-many; ECR cross-account `cosign copy`) | v1.0.0 | ci/supply-chain | P4-08 | §12.7.4, §12.7.6 | promotion from `dev` → `staging` → `prod` ECR succeeds without rebuild |
| **P4-10** | Policy stack — Trivy 0.69.3 (config + image + vuln), OPA/Conftest (Rego), Kyverno (image admission), `cdk-nag` v2.40+, `cfn-guard` v3.2+, `tflint` v0.55+ | v1.0.0 | ci/security | P4-07 | §12.8 | `_policy-gates.yml` aggregate green; each tool surfaces its findings to GHA Security tab |
| **P4-11** | CDK + ECS Fargate + Bedrock AgentCore deploy — `_cdk-synth-diff.yml`, `_cdk-deploy.yml`, `_ecs-deploy.yml`, `_bedrock-agentcore-deploy.yml` with environment-scoped synth | v1.0.0 | aws/runtime | P4-03, P4-09 | §12.7, §12.8, §12.9 | `npm run cdk:deploy:dev` produces ALB + ECS + Bedrock binding; smoke-verify passes |
| **P4-12** | Post-deploy smoke + rollback — `_smoke-verify.yml`, `_rollback.yml` (target_env, target_revision); CloudWatch SLO probes | v1.0.0 | ops/aws | P4-11 | §12.9, §12.10 | rollback workflow flips ECS service to prior revision in ≤ 5 min |
| **P4-13** | Static IaC checks — `cdk-nag`, `cfn-guard`, `tflint`, `checkov` wired into `_validate.yml` | v1.0.0 | ci/security | P4-10 | §12.8 | each tool runs on `cdk synth` output; aggregate report uploaded |
| **P4-14** | Docker image — Node 22.14-alpine3.20 base (digest-pinned), multi-arch (amd64+arm64), OCI labels, multi-stage build, `corepack` + `npm@10.9.0` | v1.0.0 | runtime/supply-chain | P0-02, P1-08 | §14.11, §11.8 | `docker buildx build` succeeds; `docker scout` 0 critical CVEs |
| **P4-15** | Dependabot v2 + Renovate v40 config — daily refresh, allow-list, group major bumps, lockfile maintenance, security-only PRs auto-merge | v1.0.0 | ci/supply-chain | P0-08 | §14.12 | both bots active in repo; one drift PR opened in first 24 h |
| **P4-16** | OSV-Scanner config — `osv-scanner.toml` ignores optional dev deps + scans production image | v1.0.0 | ci/security | P4-15 | §14.13 | `_security-scans.yml` runs `osv-scanner scan source -r .` and image scan; no high/critical |
| **P4-17** | Operational scripts catalog — ~40 npm scripts from §11.6: `clean*`, `start:debug/prof/heap`, `bundle:analyze`, `validate:*`, `gen:*`, `docs:*`, `db:*`, `image:*`, `sbom`, `provenance`, `release:*`, `perm:check`, `health:probe`, `chaos`, `preflight`, `ship` | v1.0.0 | ops | P3-32 | §11.6 | each script has a JSDoc one-liner; `tsx scripts/docs/generateScriptIndex.ts` lists them |
| **P4-18** | Memory-tier database scripts — `db:migrate`, `db:rollback`, `db:seed`, `db:reset` with `tsx scripts/db/*.ts` | v1.0.0 | memory/ops | P2-02 | §11.6 | each script idempotent; rollback runs in reverse |
| **P4-19** | Image lifecycle scripts — `image:build`, `image:scan`, `image:sign`, `image:verify`, `image:sbom` | v1.0.0 | supply-chain/ops | P4-14 | §11.6 | `npm run ship` chains build → scan → sign → push and exits 0 |
| **P4-20** | Ops scripts — `chaos`, `health:probe`, `ready:probe`, `perm:check` for runtime-side troubleshooting | v1.0.0 | ops | P2-08 | §11.6 | each script callable against a deployed env; probes return SLO-shaped JSON |

### P5 — OSS readiness & documentation (open it)

| ID | Title | Mil. | Area | Deps | Plan refs | Mechanical acceptance |
|---|---|---|---|---|---|---|
| **P5-01** | README.md scaffold — 23 sections in canonical order from §15.7.1; replaces the placeholder README from P0-01 | v1.0.0 | docs | P0-01 | §15.7.1 | `tests/contract/readmeShape.test.ts` heading-list block passes |
| **P5-02** | 12 badges row — CI, Release, Coverage, npm version, Node, TypeScript, OpenSSF Scorecard, OpenSSF Best Practices, Conventional Commits, semantic-release, License Apache 2.0, REUSE | v1.0.0 | docs | P5-01, P4-02 | §15.7.2 | `tests/contract/readmeShape.test.ts` badge-domain block passes (all 8 minimal domains present) |
| **P5-03** | Mermaid hexagonal architecture diagram in README | v1.0.0 | docs | P5-01 | §15.7.3 | `tests/contract/readmeShape.test.ts` mermaid-block check passes |
| **P5-04** | Three quick-start blocks — Local Node 22, Local Docker, AWS production (paste-ready, with expected output) | v1.0.0 | docs | P5-01, P4-14, P4-11 | §15.7.4 | `tests/contract/readmeShape.test.ts` quick-start headings A/B/C present |
| **P5-05** | HelloITWorld walkthrough in README — full E2E story with curl + JSON-RPC envelope + expected response | v1.0.0 | docs | P3-24 | §15.7.5 | `tests/contract/readmeShape.test.ts` "HelloITWorld" heading present |
| **P5-06** | `CONTRIBUTING.md` — branching model, Conventional Commits, DCO sign-off, review SLAs, test requirements | v1.0.0 | docs | P5-01, P3-04 | §15.7.6 | file checked in; OpenSSF Best Practices Gold criterion met |
| **P5-07** | `CODE_OF_CONDUCT.md` — Contributor Covenant 2.1 verbatim | v1.0.0 | docs | — | §15.7.6 | file checked in; SHA-256 matches Contributor Covenant 2.1 official |
| **P5-08** | `LICENSE` — Apache 2.0 verbatim | v0.1.0-alpha.1 | docs | — | §15.7.6 | file checked in; SPDX header in every source file via REUSE |
| **P5-09** | `CITATION.cff` per Citation File Format 1.2 | v1.0.0 | docs | — | §15.7.6 | `cffconvert --infile CITATION.cff --validate` exit 0 |
| **P5-10** | `GOVERNANCE.md` + `MAINTAINERS.md` — required for CNCF Sandbox/Incubation graduation | v1.0.0 | docs | — | §15.7.6 | both files checked in; named maintainers with GH handles + GPG fingerprints |
| **P5-11** | OSS template — 24 files in `BLANK_TEMPLATE/` (workflows, SECURITY, CODEOWNERS, PR/issue templates, dependabot, renovate, rulesets, allstar, .releaserc, CONTRIBUTING, LICENSE, README) | v1.1.0 | oss-template | P4-01..06 | §12.1.2 | `cp -R BLANK_TEMPLATE/.github/* .github/` produces a working OSS scaffold in a fresh repo |
| **P5-12** | ADR archive — `docs/adr/` with one file per `OD-1..OD-20` decision (per D-4) | v1.0.0 | docs | P5-13..16 | §10.6, §10.4 D-4 | `npm run docs:adr-index` produces a complete `docs/adr/index.md` |
| **P5-13** | `THREAT_MODEL.md` — STRIDE table per layer, attack tree, mitigations linked to §10.5 backlog (D-2) | v1.0.0 | docs/security | — | §10.4 D-2 | file checked in; covers all 6 layers; STRIDE category coverage 100 % |
| **P5-14** | `AGENT_CARD.md` — public-tier shape, full-tier shape, capability advertisement spec, OD-17 trade-off (D-3) | v1.0.0 | docs/protocols | P2-23 | §10.4 D-3 | file checked in; matches A2A spec v0.5+ |
| **P5-15** | `RUNBOOK.md` — operational runbook for incidents, rollback, on-call rotation, SLO escalation paths (D-5) | v1.0.0 | docs/ops | P4-12 | §10.4 D-5 | file checked in; smoke commands match `_smoke-verify.yml` |
| **P5-16** | `COMPLIANCE.md` — GDPR / EU AI Act / SOC 2 / ISO 42001 mapping; GenAI Profile coverage (D-13) | v1.0.0 | docs/compliance | P2-15, P2-28 | §10.4 D-13 | file checked in; each control maps to a §4 / §10.5 backlog item |
| **P5-17** | `npm run docs:lint` chain — `markdownlint-cli2@0.22.1` + `vale@3.x` + `lychee@0.18.x` wired into `.github/workflows/docs.yml` | v1.0.0 | docs/ci | P5-01 | §15.7.7 | `npm run docs:lint` exit 0; `.vale.ini` + style packs checked in |
| **P5-18** | TypeDoc HTML site published to GitHub Pages on every `main` push | v1.0.0 | docs/ci | P3-03 | §15.3.5 | `https://agentic-it-operations-rnd.github.io/va-op-alpha-ts/` serves the latest API docs |
| **P5-19** | Auxiliary doc scripts — `docs:openapi`, `docs:errors`, `docs:agent-card`, `docs:diagrams`, `docs:adr-index` (extends §11.6) | v1.0.0 | docs/ops | P5-12 | §11.6, §15.7.7 | each script produces a generated doc artifact under `docs/` |
| **P5-20** | OSS-app installs — Allstar (OpenSSF), DCO Bot, REUSE compliance, Snyk vuln scan, FOSSA license scan | v1.0.0 | oss/security | P0-07, P3-04 | §12.1.2, §15.7.6 | each app installed on the repo; Allstar + DCO + Snyk + FOSSA checks visible on PRs |

---

## §5. Dependency graph (mermaid)

```mermaid
flowchart LR
  subgraph P0["P0 — Critical-path foundation"]
    P0_01[P0-01 Repo scaffold]
    P0_02[P0-02 Node 22 LTS]
    P0_03[P0-03 husky hooks]
    P0_04[P0-04 ESLint 10 strict]
    P0_05[P0-05 SECURITY+CODEOWNERS]
    P0_06[P0-06 gitleaks]
    P0_07[P0-07 Rulesets]
    P0_08[P0-08 SHA-pinning]
  end
  subgraph P1["P1 — Foundation layers"]
    P1_01[P1-01 Configs]
    P1_04[P1-04 Domain+Ports]
    P1_05[P1-05 6 new ports]
    P1_06[P1-06 TS 6.0]
    P1_11[P1-11 Vitest 4]
    P1_12[P1-12 Repo tree]
  end
  subgraph P2["P2 — Core capabilities & hardening"]
    P2_01[P2-01..03 Adapters/Memory/Artifacts]
    P2_04[P2-04 Application]
    P2_05[P2-05 RCA-codefix]
    P2_06[P2-06..09 Protocols/Controllers/Runtime/Policy]
    P2_10[P2-10..12 SDK/Scripts/AgentCore]
    P2_13[P2-13..29 Security hardening]
  end
  subgraph P3["P3 — Quality & tests"]
    P3_01[P3-01..10 JSDoc/Release/ESLint/README contract tests]
    P3_11[P3-11..28 Test pyramid + contract catalog]
    P3_27[P3-27 pkgVersionFreshness]
  end
  subgraph P4["P4 — DevOps"]
    P4_01[P4-01..02 19+8 workflows]
    P4_03[P4-03..06 OIDC + envs + harden]
    P4_07[P4-07..10 SLSA+SBOM+Sign+Policy]
    P4_11[P4-11..14 CDK+ECS+Bedrock+Docker]
  end
  subgraph P5["P5 — OSS readiness"]
    P5_01[P5-01..05 README + quickstarts]
    P5_06[P5-06..11 Companions + OSS template]
    P5_12[P5-12..16 ADR + threat model + runbook]
  end

  P0_01 --> P0_02 --> P0_03 --> P0_04 --> P0_05
  P0_05 --> P0_06 --> P0_07 --> P0_08
  P0_08 --> P1_01 --> P1_04 --> P1_05 --> P1_06 --> P1_11 --> P1_12
  P1_12 --> P2_01 --> P2_04 --> P2_05
  P2_05 --> P2_06 --> P2_10 --> P2_13
  P2_13 --> P3_01 --> P3_11 --> P3_27
  P3_27 --> P4_01 --> P4_03 --> P4_07 --> P4_11
  P4_11 --> P5_01 --> P5_06 --> P5_12
```

---

## §6. GitHub-issue seeding

### §6.1 Seeding script

`scripts/seed-github-issues.ts` parses this file, extracts every `P{N}-{NN}`
row, and creates one GitHub issue per row via `gh issue create`. The script:

1. Reads `BACKLOG.md`.
2. Uses the regex `^\| \*\*P\d-\d+\*\*` to find backlog rows.
3. Constructs an issue body containing: title, priority, milestone, area,
   dependencies (`Depends on #N`), plan-refs, mechanical acceptance.
4. Maps the priority to a label (`priority:p0`..`priority:p5`).
5. Maps the area to one or more `area:*` labels.
6. Maps the milestone to a GitHub milestone (created if it does not exist).
7. Maps `depends-on` IDs to `gh issue` numbers via a local id↔number cache
   (`scripts/.issue-cache.json`) so reruns are idempotent.

Invoke with:

```bash
# dry run — print what would be created
tsx scripts/seed-github-issues.ts --repo Agentic-IT-Operations-RnD/va-op-alpha-ts --dry-run

# create issues (resumable; won't duplicate)
tsx scripts/seed-github-issues.ts --repo Agentic-IT-Operations-RnD/va-op-alpha-ts

# limit to one priority group
tsx scripts/seed-github-issues.ts --repo Agentic-IT-Operations-RnD/va-op-alpha-ts --priority P0

# limit to one milestone
tsx scripts/seed-github-issues.ts --repo Agentic-IT-Operations-RnD/va-op-alpha-ts --milestone v0.1.0-alpha.1
```

The script source lives at `scripts/seed-github-issues.ts` (committed
alongside this file).

### §6.2 Re-sync after plan edit

When `implementation_andrules.md` changes, regenerate this file via
`npm run backlog:sync` (which calls
`tsx scripts/sync-backlog.ts --plan implementation_andrules.md --backlog BACKLOG.md`).
The sync script re-derives the priority/milestone/owner/refs/acceptance for
each existing issue and surfaces a diff for human review; it never
overwrites without `--apply`.

### §6.3 Label taxonomy seeding

```bash
# one-shot: create all labels with consistent colors
gh label create priority:p0    --color D73A4A --description "Blocking"          --force
gh label create priority:p1    --color D93F0B --description "Foundation"        --force
gh label create priority:p2    --color FBCA04 --description "Core / hardening"  --force
gh label create priority:p3    --color 0E8A16 --description "Quality / tests"   --force
gh label create priority:p4    --color 1D76DB --description "DevOps"            --force
gh label create priority:p5    --color 5319E7 --description "OSS / docs"        --force
gh label create severity:critical --color B60205 --force
gh label create severity:high     --color D93F0B --force
gh label create severity:medium   --color FBCA04 --force
gh label create severity:low      --color C2E0C6 --force
```

---

## §7. Re-sync & maintenance

### §7.1 Issue lifecycle

| Status | Where | Trigger |
|---|---|---|
| `pending` | this file | initial state for all issues |
| `in-progress` | GitHub issue + this file | engineer assigns themselves |
| `blocked` | GitHub issue + this file | a `depends-on` issue is not closed |
| `done` | GitHub issue closed; this file marks ✅ | mechanical-acceptance passes on `main` |

`scripts/sync-backlog-status.ts` reads the issue states from GitHub and
updates a column in this file (`Status`) that is intentionally **not** part
of the seed-script payload — it's display-only.

### §7.2 Weekly review cadence

Every Monday at 09:00 UTC, the `nightly.yml` workflow extension `weekly-review.yml`:

1. Pulls all open issues.
2. Computes velocity (closed last 7 d) per priority.
3. Computes blocker chains (issues with > 2 unclosed `depends-on`).
4. Posts a summary comment to issue #1 (the meta-tracking issue) with the
   updated priority counts and any priority drift since last week.

### §7.3 Acceptance — what BACKLOG.md commits the repo to

By landing this file, the repo commits to:

1. Every line of work done in `va-op-alpha-ts` corresponds to a P{N}-{NN}
   issue ID.
2. PRs include `Closes P{N}-{NN}` in the body so the seeding script can
   close issues automatically on merge.
3. New work that does not fit any existing issue → add a new P{N}-{NN} row
   here first; do not open free-form issues.
4. The §2.1 critical-path lane is the source-of-truth ordering for
   single-engineer work; deviations require a comment on the meta-tracking
   issue explaining the trade-off.
5. The plan (`implementation_andrules.md`) and the backlog stay in sync via
   `npm run backlog:sync`. CI fails if a `## §N` heading appears in the
   plan that has no corresponding entry in §3 of this file.
