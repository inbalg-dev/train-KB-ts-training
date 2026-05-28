# TS-P0 — TypeScript Clean Code & Structure Sweep

> **Authoritative status.** Generated **2026-05-10** from
> `/Users/itayn/.cursor/plans/ts_clean-code_p0_issues_61a405e3.plan.md` §1 (audit) + §3 (issue list).
> Every issue traces to a concrete `file:line` violation found in the actual `va-op-alpha-ts`
> Fastify hexagonal codebase against the framework-neutral subset of "TypeScript Clean Code,
> Structure, And Execution Guidelines".
>
> **What this is.** One `##` heading per GitHub issue. Each section is parsed verbatim by
> [`scripts/seedTsCleanCodeTickets.ts`](../../scripts/seedTsCleanCodeTickets.ts) — heading becomes
> the issue title, the front-matter blockquote line carries labels + milestone, the rest of the
> section becomes the issue body.
>
> **Companion doc.** [`docs/architecture/ts-agent-capability-p0-tickets.md`](./ts-agent-capability-p0-tickets.md)
> holds the 20 capability issues (`TS-CAP-P0-01..20`). Both docs feed the same seeder.
>
> **Tracking epic.** `TS-EPIC-01` — *Enterprise Agentic TypeScript Starter Kit — P0 sweep
> (Hygiene + Capability)*.

---

## Table of Contents

- [Type-safety & Domain modeling](#type-safety--domain-modeling) — `TS-P0-01..05`
- [Trust boundaries & Runtime validation](#trust-boundaries--runtime-validation) — `TS-P0-06..09`
- [Async & Cancellation](#async--cancellation) — `TS-P0-10..12`
- [Error handling & Observability](#error-handling--observability) — `TS-P0-13..14`
- [Security, Tenancy & Idempotency](#security-tenancy--idempotency) — `TS-P0-15..18`
- [Modules & Public APIs](#modules--public-apis) — `TS-P0-19..20`
- [Testing](#testing) — `TS-P0-21..24`

---

## Type-safety & Domain modeling

## [TS-P0-01] Brand every enterprise ID at every layer boundary

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:foundation` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Type Safety" + §"Domain Modeling": "use branded / nominal types for every domain identifier; never let raw `string` cross a layer boundary". The repo already has the `Branded<T,B>` infrastructure but does not apply it.

### What (current state)

- Branding infrastructure exists in [`src/domain/identifiers/identifiers.types.ts`](../../src/domain/identifiers/identifiers.types.ts) (`Branded<T,B>`, `__brand` symbol, schemas for `TenantId`, `RunId`, `ArtifactId`, etc.).
- ~45 sites still use bare `string` for these IDs across `src/{adapters,application,policy,artifacts,memory,runtime}/`.
- Conflict: `ArtifactIdSchema` enforces UUID but `RcaCodefixService` constructs `${workflowId}:patch` as an "artifact id".

### How

1. Audit every `string` typed parameter / field that semantically represents an ID; replace with the corresponding branded alias from `src/domain/identifiers/`.
2. Add missing brands as needed (`SessionId`, `PrincipalId`, `ApproverId`, `MemoryRecordId`, `AgentId`, `AgentAliasId`, `BundleHash` (= `Sha256Hex`)).
3. Resolve the `ArtifactId` UUID-vs-`${workflowId}:patch` conflict by introducing `RcaArtifactKey` as a separate branded type (format `${WorkflowId}:patch`); `ArtifactId` stays UUID-only.
4. Cross every layer boundary by parsing through the brand's Zod schema (`fooSchema.parse(rawString)`) — never with a cast.
5. Update tests that construct IDs via raw strings to use the schema-parse helper.

### Coding standards

`import type { TenantId } from '@domain/identifiers'` — never `string` for IDs; brand parse helpers live next to the brand types and are the only way to construct a branded value at runtime; no `as TenantId` casts anywhere.

### Strict mechanical acceptance

- [ ] `npm run typecheck` exits 0.
- [ ] `npm run lint -- --max-warnings=0` exits 0.
- [ ] `npm run boundaries` exits 0.
- [ ] New `tests/contract/identifiers/brandsApplied.test.ts` (TS source-text scan) asserts no occurrence of `tenantId: string`, `runId: string`, etc., outside `src/domain/identifiers/` itself.
- [ ] `tests/property/idempotencyKey.test.ts` and any other ID-constructing tests use schema-parse, not raw strings.

### Definition of done

- [ ] PR titled `refactor(domain): brand every enterprise ID at layer boundaries (closes TS-P0-01)`.
- [ ] All gates green on `main`.
- [ ] `etc/api-report.md` shows the new brands as part of the public surface (or as `@internal` per scope).
- [ ] New ADR `docs/adr/ADR-NNN-branded-identifiers.md` documents the `RcaArtifactKey` split.

### Out of scope

Branding numeric measurements / non-identifier strings (`Email`, `Url`, `IpAddress`); migrating SDK clients of consumers of the public API (downstream issue once `TS-CAP-P0-19/20` ship).

---

## [TS-P0-02] Add `assertNever` helper and adopt across discriminated-union consumers

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:foundation` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Exhaustiveness": every consumer of a discriminated union must use a `switch` with `default: assertNever(x)` so the compiler enforces exhaustive handling.

### What (current state)

- Audit found **0 `assertNever` / `unreachable` helpers and 0 `switch` statements** in `src/`.
- FSM uses `Record<State, …>` for transitions (good) but no exhaustiveness pattern for union narrowing.
- Several `if`-chains over `kind` / `status` / `type` / `reason` / `code` exist that would silently drop a new case.

### How

1. Add `src/utils/exhaustive.ts`:
   ```ts
   export function assertNever(x: never, ctx?: string): never {
     throw new Error(`unreachable: ${ctx ?? ''} ${JSON.stringify(x)}`);
   }
   ```
2. Update `src/utils/index.ts` (or create) to re-export `assertNever`.
3. Migrate every `if`-chain over a discriminator to `switch + default: assertNever(x)`. Order: domain → application → adapters → controllers → protocols → policy → memory → runtime.
4. Update `eslint.config.mjs` rule `@typescript-eslint/switch-exhaustiveness-check` (already enabled) to also require `requireDefaultForNonUnion: false`.

### Coding standards

`switch (x.kind)` is the canonical form; the `default` arm calls `assertNever(x, 'callerContext')`; never use `if (x.kind === 'A') { ... } else if (x.kind === 'B') { ... }`.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/unit/utils/exhaustive.test.ts` (new) asserts `assertNever` throws with the documented message shape.
- [ ] `tests/contract/exhaustivenessPattern.test.ts` (new, AST-grep based) — assert no `if (x.kind === ...)` chains remain in `src/` for known discriminator names.

### Definition of done

- [ ] PR titled `refactor(utils): add assertNever and adopt across unions (closes TS-P0-02)`.
- [ ] All gates green.

### Out of scope

Refactoring boolean flag conditionals into discriminated unions (a separate code-quality issue).

---

## [TS-P0-03] Eliminate `as unknown as` and `Record<string, unknown>` cast pattern in the SDK

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:sdk` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Type Safety": "no `as unknown as T` and no `Record<string, unknown>` at trust boundaries — parse with Zod and return strongly-typed values."

### What (current state)

- [`src/sdk/index.ts:91`](../../src/sdk/index.ts) — `as unknown as RuntimeHealth` cast.
- Recurring `as Readonly<Record<string, unknown>>` in canonical-JSON helpers across `controllers`, `policy`, `protocols`, `application`.
- SDK methods rely on these casts to satisfy TypeScript without runtime guarantees.

### How

1. Author `src/sdk/sdk.zod.ts` with explicit Zod schemas: `RuntimeHealthSchema`, `RuntimeAgentCardSchema`, `JsonRpcResponseSchema<TResult, TError>`.
2. Refactor `SDK.#request` and the public methods (`health`, `a2a`, `mcp`) to call `schema.parse(json)` and return `z.infer<typeof schema>` — no casts.
3. Replace `as Readonly<Record<string, unknown>>` cast pattern in canonical-JSON helpers with a generic `JsonValue` recursive type.
4. Public types are re-exported from `src/sdk/index.ts` so consumers can import them without `unknown`.

### Coding standards

Every wire-side payload passes through a Zod schema; no cast types from `unknown` to a structured shape; SDK errors are typed via `Result<T, SdkRequestError>` (depends on TS-P0-04 + TS-P0-05).

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `npm run test:unit -- src/sdk/__tests__/client.test.ts` covers happy + sad paths.
- [ ] `tests/contract/sdk/noUnsafeCasts.test.ts` (new, AST scan) — assert no `as unknown as` in `src/sdk/`.
- [ ] `etc/api-report.md` shows the new exported types.

### Definition of done

- [ ] PR titled `refactor(sdk): eliminate as-unknown-as casts (closes TS-P0-03)`.
- [ ] All gates green.

### Out of scope

Replacing the hand-written SDK with a generated client (that's `TS-CAP-P0-20`).

---

## [TS-P0-04] Adopt `Result<T, E>` discriminated union for expected failures

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:foundation` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Error Handling" + §"Function Guidelines": "expected failures are values, not exceptions; throw only for programmer errors."

### What (current state)

- `verifyBearerToken` has 4 throw sites in [`src/application/index.ts:355-385`](../../src/application/index.ts).
- `RcaCodefixService.start` / `approvePr` throw on `workflow not found`.
- `validateRcaGeneratedPatch` throws on `unsignedDependency`.
- `loadContractBundle` / `loadManifestBundle` throw on missing files.

### How

1. Add `src/utils/result.ts`:
   ```ts
   export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };
   export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
   export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
   ```
2. Migrate `verifyBearerToken` → `Result<VerifiedToken, AuthError>`; `RcaCodefixService.start/approvePr` → `Result<RcaState, RcaCodefixError>`; `validateRcaGeneratedPatch` → `Result<ValidatedPatch, RcaPatchValidationError>`; `loadContractBundle` / `loadManifestBundle` → `Result<Bundle, BundleLoadError>`.
3. Update controllers (`src/controllers/index.ts`) to map `Result.err` arms to JSON-RPC error codes (depends on TS-P0-13).
4. Update tests to assert `ok`/`err` shape, not thrown exceptions.

### Coding standards

`Result` is the return shape for any operation that can fail with a domain-known error; only programmer errors (invariant violations, impossible-state) use `throw`; never wrap `throw` in `try/catch` to convert to Result — refactor the throwing function instead.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/result/migratedSurfaces.test.ts` (new) asserts the migrated functions return `Result`, not throw.
- [ ] All existing tests still pass.

### Definition of done

- [ ] PR titled `refactor(application): adopt Result<T,E> for expected failures (closes TS-P0-04)`.
- [ ] All gates green.

### Out of scope

Migrating every adapter throw to Result (only the four named application services); introducing an `Either` / `effect-ts` library (`Result` is a hand-rolled type).

---

## [TS-P0-05] Normalize the domain-error hierarchy

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:foundation` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Classes" + §"Error Handling": "every domain error is a typed class extending a single root with a `code` discriminator; never echo raw parser / stderr text in `message`."

### What (current state)

- `TaskDomainError`, `ContractsError`, `ManifestError`, `ApprovalTokenError`, `AgentCoreUnavailableError`, `CircuitOpenError`, `SdkRequestError`, `RcaPatchValidationError` each have inconsistent shapes — some use `reason`, some `kind`, some no discriminator at all.
- `ManifestInvalidContentError` and `cursor cli failed: …` echo raw parser / stderr text.

### How

1. Author `src/domain/errors/domainError.ts` exporting abstract `DomainErrorBase` with readonly `code: string` discriminant + optional `correlationId: CorrelationId`.
2. Rename `ApprovalTokenError.reason` → `code`; `AgentCoreUnavailableError.kind` → `code`; add `code` to `CircuitOpenError`, `SdkRequestError`, `RcaPatchValidationError`.
3. Strip raw stderr/parser text from `message`; preserve in a redactable `details: unknown` field that is only logged server-side (not returned to clients).
4. Update controllers / SDK error mapping (TS-P0-13) to use `code` for the JSON-RPC `error.data.code`.

### Coding standards

Error classes are immutable (`readonly` fields); never `Error.message = ...`; `code` is a string-literal union per error class; domain errors `extend DomainErrorBase`, never `Error` directly.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/errors/codeDiscriminator.test.ts` (new) asserts every `DomainErrorBase` subclass has `code` and `code` is a string literal.
- [ ] `tests/contract/errors/noLeakage.test.ts` (new) — for each domain error, message must not match a regex of common stderr fragments.

### Definition of done

- [ ] PR titled `refactor(domain): normalize domain-error hierarchy (closes TS-P0-05)`.
- [ ] All gates green.

### Out of scope

Replacing the `Error` JS class entirely (we still extend it transitively); introducing a third-party error library.

---

## Trust boundaries & Runtime validation

## [TS-P0-06] Centralize env config in a single typed runtime-config module

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:runtime` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Configuration" + §"Runtime Validation And Trust Boundaries": "process.env reads happen exactly once, in a typed bootstrap module; everything else takes the parsed config as input."

### What (current state)

- Audit found **0 `process.env` reads in `src/`** — but **no env-bootstrap module either**. ESLint rule `n/no-process-env` is enabled but no exception zone exists.
- `createRuntimeApp` does not accept a typed config; defaults are scattered.

### How

1. Author `src/runtime/runtimeConfig/{runtimeConfig.types.ts, runtimeConfig.zod.ts, runtimeConfig.service.ts, runtimeConfig.spec.ts, index.ts}` per the modular folder contract.
2. `runtimeConfig.zod.ts`: `RuntimeConfigSchema` with required (`VA_OP_TENANT_ID`, `VA_OP_BUNDLE_HASH`) and optional fields (`OTEL_EXPORTER_OTLP_ENDPOINT`, `MODEL_PROVIDER`, `REASONING_STRATEGY`, etc.).
3. `runtimeConfig.service.ts`: `loadRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig` that fails fast on required vars.
4. Update `createRuntimeApp(config: RuntimeConfig)` so the rest of `src/` does not read `process.env`.
5. Update `eslint.config.mjs` to allow `n/no-process-env` exception only for `src/runtime/runtimeConfig/runtimeConfig.service.ts`.

### Coding standards

The runtime-config module is the only file in `src/` that may read `process.env`; all other modules receive parsed config via dependency injection; the schema is exhaustive — no `z.string().optional()` without a default.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/unit/runtime/runtimeConfig/loadRuntimeConfig.test.ts` covers required, optional defaults, and invalid value cases.
- [ ] `tests/contract/runtimeConfig/noEnvLeakage.test.ts` (new, AST scan) — assert no `process.env.*` reads outside the bootstrap module.

### Definition of done

- [ ] PR titled `feat(runtime): centralize env config in runtimeConfig module (closes TS-P0-06)`.
- [ ] All gates green.

### Out of scope

Per-tenant runtime config (a separate issue once multi-tenant runtimes are needed); secret rotation pipeline.

---

## [TS-P0-07] Apply Zod schema parse at every config-bundle load boundary

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:foundation` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Runtime Validation And Trust Boundaries": "every external file / wire payload passes through a Zod schema before being treated as typed."

### What (current state)

- [`src/configs/manifest/manifest.service.ts`](../../src/configs/manifest/manifest.service.ts) `loadManifestBundle` defines `ConfigBundleSchema` but never calls `.parse()`.
- [`src/application/contracts/contracts.service.ts`](../../src/application/contracts/contracts.service.ts) `loadContractBundle` defines `ContractBundleSchema` but never calls `.parse()`.
- Per-file YAML parses are returned as `unknown`.

### How

1. Update `loadManifestBundle` to `ConfigBundleSchema.parse(rawObject)` before return.
2. Update `loadContractBundle` to `ContractBundleSchema.parse(rawObject)` before return.
3. For each per-file YAML payload, define a sub-schema and parse before merging into the bundle object.
4. Map any `ZodError` to `BundleLoadError` (depends on TS-P0-04 + TS-P0-05) with `details = error.errors` server-side only.

### Coding standards

`secure-json-parse` (already a dep) wraps any `JSON.parse` of untrusted input; `js-yaml.load` is invoked with `{ schema: FAILSAFE_SCHEMA }` to disable function/regex tags; schema parse failure produces a typed Result, never a thrown unhandled exception.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/configs/manifest.parse.test.ts` (new) — feed an invalid bundle, assert `Result.err` with code `BundleLoadError`.
- [ ] `tests/contract/contracts/contracts.parse.test.ts` (new) — same for `loadContractBundle`.

### Definition of done

- [ ] PR titled `feat(configs): parse manifest+contracts bundles via Zod (closes TS-P0-07)`.
- [ ] All gates green.

### Out of scope

Replacing `js-yaml` with a stricter YAML parser; signing the bundles (downstream supply-chain issue).

---

## [TS-P0-08] Wire real JSON-RPC dispatch behind `/jsonrpc`

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:protocols` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Runtime Validation And Trust Boundaries" + §"Modules And Public APIs": every protocol method has a typed parameter schema and a typed result; "stub returns" are not acceptable.

### What (current state)

- [`src/runtime/index.ts:220`](../../src/runtime/index.ts) is `app.post('/jsonrpc', () => ({ ok: true }))` — a stub.
- No per-method JSON-RPC params Zod validation registry.

### How

1. Author `src/protocols/jsonRpc/methodRegistry.ts`: `Record<string, { paramsSchema: z.ZodType; handler: (params, ctx) => Promise<Result<unknown, DomainErrorBase>> }>`.
2. Register canonical methods: `tasks/create`, `tasks/get`, `tasks/cancel`, `mcp/tools/list`, `mcp/tools/call`, `agent/health`, `agent/card`.
3. Replace the stub with a dispatcher that validates `request.params` via the matching schema; emits `-32602 Invalid params` on Zod failure.
4. Map `Result.err` arms (TS-P0-04) to JSON-RPC error codes per A2A/MCP spec (`-32602`, `-32001`, `-32002`).
5. Apply `Promise.allSettled` for batch (depends on TS-P0-11).

### Coding standards

Per-method registry entries colocate `paramsSchema`, `resultSchema`, and `handler`; schemas live in `src/schemas/` (existing) or in the method's owning service folder; no cross-cutting "any-method" handler.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/e2e/jsonRpc.e2e.test.ts` (new) — POST `tasks/create` then `tasks/get`, assert wire envelope shape.
- [ ] `tests/contract/protocols/jsonRpcMethodRegistry.test.ts` — every registered method has a `paramsSchema` and a `resultSchema`.

### Definition of done

- [ ] PR titled `feat(protocols): wire real JSON-RPC dispatch (closes TS-P0-08)`.
- [ ] All gates green.

### Out of scope

Streaming responses (TS-CAP-P0-17 covers MCP streamable HTTP); WebSocket transport.

---

## [TS-P0-09] Validate AWS Bedrock + SQLite output at trust boundaries

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:adapters` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Runtime Validation And Trust Boundaries": "any payload from a vendor SDK or DB row is `unknown` until parsed."

### What (current state)

- [`src/runtime/agentcoreApp.ts:111`](../../src/runtime/agentcoreApp.ts) returns AWS Bedrock invocation result `unknown` without a Zod parse.
- [`src/memory/index.ts:435-447`](../../src/memory/index.ts) `JSON.parse(row.metadata_json)` is cast `as ...` without validation.
- `as Readonly<Record<string, unknown>>` casts at trust boundaries.

### How

1. Add `AgentCoreInvokeOutputSchema` in `src/runtime/agentcoreApp.zod.ts`; parse the AWS response before returning.
2. Add `SqliteRowSchema` and `MemoryMetadataSchema` in `src/memory/memory.zod.ts`; parse SQLite rows + the inner JSON metadata.
3. Drop every `as Readonly<Record<string, unknown>>` cast at trust boundaries; replace with `z.record(z.string(), z.unknown()).parse(...)` only when truly opaque.
4. Map parse failures to typed adapter errors (TS-P0-05) — never crash the runtime.

### Coding standards

External payloads enter the codebase only through a Zod parse; the parse function returns a `Result<Parsed, ParseError>`; downstream code consumes the typed shape.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/runtime/agentcoreApp.parse.test.ts` (new) — feed a malformed AWS response, assert typed parse error.
- [ ] `tests/contract/memory/sqliteRow.parse.test.ts` (new) — feed a malformed row, assert typed parse error.

### Definition of done

- [ ] PR titled `feat(adapters): validate Bedrock+SQLite payloads at trust boundaries (closes TS-P0-09)`.
- [ ] All gates green.

### Out of scope

Replacing AWS SDK with a different client; SQLite migration tooling (already exists).

---

## Async & Cancellation

## [TS-P0-10] Plumb `AbortSignal` through every adapter and SDK method

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:adapters` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Async And Promises": "every long-running operation is cancellable; pass a `signal: AbortSignal` and honor it inside `setTimeout`, `fetch`, child-process, AWS SDK calls."

### What (current state)

- 3 adapters with no `AbortSignal`: `LocalDevSandboxLifecycle`, `LocalObjectArtifactAdapter`, `CursorCliCodeAgentAdapter` in [`src/adapters/index.ts`](../../src/adapters/index.ts).
- [`src/sdk/index.ts:113`](../../src/sdk/index.ts) `fetch` has no timeout.
- [`src/runtime/agentcoreApp.ts:108-111`](../../src/runtime/agentcoreApp.ts) AWS `client.send` has no abort.
- [`spawn` in `src/adapters/index.ts:651-670`](../../src/adapters/index.ts) has no timeout / kill on abort.

### How

1. Update every port interface in `src/ports/*.port.ts` to declare optional `signal?: AbortSignal` on async methods.
2. Update each adapter's implementation:
   - SDK `#request` — pass `signal` to `fetch` and chain with `AbortSignal.timeout`.
   - `agentcoreApp.invoke` — pass `abortSignal` to AWS client `send` config.
   - `LocalDevSandboxLifecycle.{createWorkspace,cleanup}` — propagate to underlying ops.
   - `LocalObjectArtifactAdapter.{write,read}` — propagate to `fs/promises`.
   - `CursorCliCodeAgentAdapter.run` — `child.kill('SIGTERM')` on abort; `child.kill('SIGKILL')` after grace period.
3. Default each public method to a deadline (`AbortSignal.timeout(opts.timeoutMs ?? defaults)`).
4. Add per-method timeout override in `runtimeConfig`.

### Coding standards

`signal?: AbortSignal` is the LAST optional argument; adapters compose `AbortSignal.any([opts.signal, AbortSignal.timeout(deadline)])`; abort listeners detach in a `finally` to avoid leaks.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/integration/adapters/abortSignal.integration.test.ts` (new) — for each adapter, abort mid-operation, assert prompt cancellation + cleanup.
- [ ] `tests/contract/ports/abortSignalPropagation.test.ts` (new, AST scan) — every async port method declares optional `signal?: AbortSignal`.

### Definition of done

- [ ] PR titled `refactor(adapters): plumb AbortSignal through all async ops (closes TS-P0-10)`.
- [ ] All gates green.

### Out of scope

Cancellation through Temporal workflows (TS-CAP-P0-03 handles it natively); Browser-only `AbortSignal.any` polyfills.

---

## [TS-P0-11] Replace `Promise.all` over JSON-RPC batch with `Promise.allSettled`

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:protocols` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Async And Promises": "in a batch request, one failed item must not abort siblings; emit a typed envelope per item."

### What (current state)

- [`src/controllers/index.ts:91-93`](../../src/controllers/index.ts) uses `Promise.all` over a JSON-RPC batch — one throw fails the whole batch and never produces a wire response for the surviving items.

### How

1. Replace `Promise.all` with `Promise.allSettled`.
2. For each settled item, wrap in a per-item handler that emits a JSON-RPC envelope (success or error) — never propagate the rejection.
3. Map error codes via the catalog from TS-P0-13.

### Coding standards

`Promise.allSettled` is the canonical batch primitive; the per-item wrapper is pure (no side effects beyond logging); rejections are recorded with structured logger + correlation id.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/protocols/jsonRpcBatch.test.ts` (new) — submit a batch with one failing item, assert all sibling envelopes are returned + the failed item carries a typed error.

### Definition of done

- [ ] PR titled `refactor(controllers): JSON-RPC batch via allSettled (closes TS-P0-11)`.
- [ ] All gates green.

### Out of scope

Per-item parallelism limits / queueing; rate-limit interactions (separate issue).

---

## [TS-P0-12] Replace silent SQLite-fallback `catch` with structured warn + metric

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:memory` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Error Handling": "no `try { … } catch { /* swallow */ }`; a fallback path is observable."

### What (current state)

- [`src/memory/index.ts:179-184`](../../src/memory/index.ts) silently `catch { this.#database = undefined; }` when SQLite open fails — operators have no signal that the fallback is engaged.

### How

1. Replace the silent catch with a structured pino warn line including the underlying error, the SQLite path, and the fallback decision.
2. Increment a counter metric `memory_sqlite_fallback_total` (label: tenant_id) — leverages the OTEL metrics pipeline that lands with TS-CAP-P0-06.
3. Surface a `MemoryAdapterDegraded` event so the audit log captures it (TS-CAP-P0-16).

### Coding standards

Logger uses the existing pino instance; metric name follows OTEL naming conventions; never `console.log`.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/integration/memory/sqliteFallback.integration.test.ts` (new) — point the adapter at an unwritable path, assert warn is emitted + counter increments.

### Definition of done

- [ ] PR titled `refactor(memory): observe SQLite fallback explicitly (closes TS-P0-12)`.
- [ ] All gates green.

### Out of scope

Choosing a different fallback strategy (e.g. in-memory-only); persistent retry of the failed open.

---

## Error handling & Observability

## [TS-P0-13] Replace raw `error.message` JSON-RPC mapping with a safe catalog

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:protocols` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Error Handling" + §"Security": "never echo internal exception text on the wire — surface a typed `code` that consumers can match against."

### What (current state)

- [`src/controllers/index.ts:117-122`](../../src/controllers/index.ts) forwards raw `error.message` as JSON-RPC `-32603` body — leaks internal details (stack traces, file paths, secrets potentially).
- No `correlationId` propagation in error data.

### How

1. Author `src/controllers/errorCatalog.ts` mapping domain `code` → JSON-RPC `code` and a stable user-facing message.
2. Replace the `error.message` echo with `{ code: jsonRpcCode, message: catalog[domainCode].message, data: { code: domainCode, correlationId } }`.
3. Map A2A/MCP error codes per spec: `-32602` invalid params, `-32001` auth, `-32002` rate limit, `-32603` internal (last resort, no echo).
4. Always include `correlationId` from request context (depends on TS-P0-14).

### Coding standards

The catalog is exhaustive (TS-P0-02 `assertNever` over the domain codes); user-facing messages are i18n-ready (key-only); internal details only logged server-side.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/protocols/errorCatalog.test.ts` (new) — for every domain `code`, assert a catalog entry exists.
- [ ] `tests/contract/protocols/noLeakage.test.ts` (new) — emit a representative error per code, assert no internal text appears in the response.

### Definition of done

- [ ] PR titled `refactor(protocols): safe JSON-RPC error catalog (closes TS-P0-13)`.
- [ ] All gates green.

### Out of scope

Public-facing error messages localization; error code stability across major versions (separate ADR).

---

## [TS-P0-14] Add Fastify `setErrorHandler` + correlation ID propagation

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:runtime` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Error Handling" + §"Security": "framework-default error handlers leak internals; install a typed handler with redaction; propagate W3C `traceparent` so logs / spans / errors share a single correlation ID."

### What (current state)

- [`src/runtime/index.ts`](../../src/runtime/index.ts) has no `app.setErrorHandler`.
- pino logger is `false` (effectively disabled) and has no `redact` config.
- No correlation ID generation or propagation across the request lifecycle.

### How

1. Install `app.setErrorHandler((error, request, reply) => { ... })` returning:
   - 5xx: minimal body `{ code, message, correlationId }`, no stack, no internals.
   - 4xx: structured validation details only (`error.validation` from Fastify).
   - Server-only pino log line with full error + correlationId.
2. Enable pino with explicit `redact: { paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers.set-cookie', 'pii.*'] }`.
3. Add a Fastify `onRequest` hook that derives a `CorrelationId` from inbound `traceparent` header (or generates one); attach to `request.correlationId` (typed via decorator).
4. Logger wraps every log line with `correlationId` automatically (`app.log.child({ correlationId })`).

### Coding standards

`CorrelationId` is a branded type (`Branded<string, 'CorrelationId'>` per TS-P0-01); log redaction rules enumerated as constants; the error handler is the only place that converts thrown errors to wire shape.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/integration/runtime/errorHandler.integration.test.ts` (new) — induce 4xx + 5xx, assert no stack on wire + correlationId present.
- [ ] `tests/integration/runtime/redaction.integration.test.ts` (new) — log a request carrying `Authorization`, assert pino output redacts it.

### Definition of done

- [ ] PR titled `feat(runtime): Fastify error handler + correlation ID (closes TS-P0-14)`.
- [ ] All gates green.

### Out of scope

Distributed-trace export (lands with TS-CAP-P0-06); per-tenant log routing.

---

## Security, Tenancy & Idempotency

## [TS-P0-15] Run prompt-injection scanner on memory write + fail-closed

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:memory` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Security" + repo README ("memory writes scan for prompt-injection"): the README claims a write-side scan but the implementation only scans on retrieval and "allows when missing".

### What (current state)

- [`src/memory/index.ts`](../../src/memory/index.ts) `JailbreakPatternScanner` is invoked only in retrieval; write path skips it.
- Line ~407 has `?? true` "allow when missing" — fail-open, unsafe in production.

### How

1. Wire `ContentSafetyScannerPort.scan` (or `JailbreakPatternScanner`) into the memory **write** path, before the row is inserted.
2. Replace `?? true` with **fail-closed in production**: when no scanner is configured, deny the write and log a warning. Allow only via explicit dev flag `runtimeConfig.allowMemoryWriteWithoutScanner === true`.
3. Apply the same fail-closed policy to the retrieval path.
4. Audit-log every block with the scanner decision shape (depends on TS-CAP-P0-16 if available, otherwise pino).

### Coding standards

Scanner is invoked through the port (no direct adapter dep in `memory/index.ts`); fail-closed default is hard-coded; the dev flag emits a startup warn.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/integration/memory/promptInjectionWriteScan.integration.test.ts` (new) — write a prompt-injection payload, assert it's blocked.
- [ ] `tests/integration/memory/failClosedNoScanner.integration.test.ts` (new) — production config, no scanner, assert all writes blocked with a typed error.

### Definition of done

- [ ] PR titled `feat(memory): prompt-injection scan on write + fail-closed (closes TS-P0-15)`.
- [ ] All gates green.

### Out of scope

Multi-adapter prompt-injection chain (that's TS-CAP-P0-14); training a custom classifier.

---

## [TS-P0-16] Run artifact scanner pipeline inside `LocalObjectArtifactAdapter.write`

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:artifacts` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Security" + README ("artifact writes are layered-scanned"): README claims scanning but the actual write path skips the pipeline.

### What (current state)

- [`src/adapters/index.ts:516-558`](../../src/adapters/index.ts) `LocalObjectArtifactAdapter.write` calls `writeFile` directly without invoking `ArtifactScannerPipeline.scan(input)`.
- Scanner pipeline exists in code but is not wired into the dependency graph.

### How

1. Inject `ArtifactScannerPipeline` (or its port equivalent) into `LocalObjectArtifactAdapter`'s constructor.
2. In `write(input)`: call `await scanner.scan(input)`; deny on any pipeline `fail` — return a typed error.
3. Wire the pipeline into the runtime DI graph (`createRuntimeApp`).
4. Audit-log every scan decision.

### Coding standards

Adapter constructor takes the scanner via DI (testable); scan failures map to a typed `ArtifactRejectedError` (TS-P0-05); never write before scan completes.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/integration/artifacts/writeScanner.integration.test.ts` (new) — feed a malicious artifact (e.g. `<script>` payload), assert write is denied.
- [ ] `tests/contract/artifacts/scannerWired.test.ts` (new) — assert `LocalObjectArtifactAdapter` constructor requires a scanner.

### Definition of done

- [ ] PR titled `feat(artifacts): scan-on-write pipeline (closes TS-P0-16)`.
- [ ] All gates green.

### Out of scope

Adding new scanner stages (Yara, ClamAV) — those are downstream extensions to the pipeline.

---

## [TS-P0-17] Stop returning the full `agentCard` on bearer-header presence

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:runtime` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Security": "verify before disclosing"; bearer header presence is not authentication.

### What (current state)

- [`src/runtime/index.ts:217-218`](../../src/runtime/index.ts) returns the full `agentCard` (including `authentication?: unknown`) whenever an `Authorization` header is present, without verifying the bearer token.

### How

1. Define `RuntimeAgentCardPublicView` (Zod schema) — public fields only (`name`, `description`, `version`, supported protocols, public endpoints).
2. Define `RuntimeAgentCardPrivateView` — private fields (`authentication`, internal endpoints, capability list).
3. Default response is the public view.
4. Switch to private view ONLY after the bearer token is verified by the auth port (depends on TS-P0-04 + TS-P0-05).
5. Emit audit events on both private-view returns and verification failures.

### Coding standards

Public/private views are explicit Zod schemas; no spreading of the full `agentCard` object; bearer verification is centralized in the auth port.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/integration/runtime/agentCardAuth.integration.test.ts` (new) — three cases: no header (public), invalid bearer (public + audit), valid bearer (private + audit).

### Definition of done

- [ ] PR titled `feat(runtime): gate agent-card private view by bearer verification (closes TS-P0-17)`.
- [ ] All gates green.

### Out of scope

OAuth 2.0 / mTLS variants — those land with TS-CAP-P0-17 + TS-CAP-P0-18.

---

## [TS-P0-18] Add `Idempotency-Key` support across the public surface

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:security` · **Area:** `area:policy-auth` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Security, Performance, Configuration, And Generated Code": "every mutating endpoint must support `Idempotency-Key` so retries don't double-apply."

### What (current state)

- 0 idempotency-key handling anywhere in `src/`.
- Mutating endpoints (`tasks/create`, `rca_codefix_*`, MCP `tools/call`, `RcaCodefixService.approvePr`) are not safely retryable.

### How

1. Author `src/ports/idempotencyCache.port.ts` — `read(key, ttl)` / `write(key, envelope, ttl)`.
2. In-memory TTL-bounded adapter `src/adapters/idempotencyCache/inMemory/`.
3. SQLite-backed adapter `src/adapters/idempotencyCache/sqlite/` reusing the existing memory table.
4. Controllers extract `Idempotency-Key` header (if present) and hash inputs per-tenant — `key = sha256(tenantId + canonicalJson(params))`.
5. On replay, return the cached envelope verbatim.
6. Apply to `tasks/create`, `rca_codefix_*`, MCP `tools/call`, `RcaCodefixService.approvePr`.

### Coding standards

Cache keys deterministic (canonical-JSON from TS-P0-22); TTL configurable per endpoint; cache misses fall through to normal processing; never expose another tenant's response.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/property/idempotencyKey.test.ts` (existing untracked) wired against the new module — same key + same input ⇒ same envelope.
- [ ] `tests/contract/policy/idempotencyTenantIsolation.test.ts` (new) — same key + same input but different tenant ⇒ different envelope (no cross-tenant collision).

### Definition of done

- [ ] PR titled `feat(policy): Idempotency-Key support (closes TS-P0-18)`.
- [ ] All gates green.

### Out of scope

Distributed (Redis-backed) idempotency cache; cross-region replication.

---

## Modules & Public APIs

## [TS-P0-19] Replace 18× `export *` in `src/index.ts` with explicit named exports

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:sdk` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Modules And Public APIs": "the public barrel exports an intentional surface; `export *` is an anti-pattern that leaks internals and breaks consumers on internal renames."

### What (current state)

- [`src/index.ts:13-32`](../../src/index.ts) has 18 lines of `export * from './x'` — public surface is whatever each layer's barrel happens to export today.

### How

1. For each `export * from './x'`, replace with explicit `export { Name1, Name2, ... } from './x'` — listing only the symbols intended for consumers.
2. Mark internal symbols with `@internal` TSDoc tags so api-extractor strips them from the public report.
3. Run `npm run docs:api-extract` and review `etc/api-report.md` for unintended exposure.
4. Fix any consumer (tests, scripts) that imported from a now-internal path.

### Coding standards

Public exports are listed alphabetically; each export carries `@public` TSDoc; the barrel does not re-export utility / private types.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `npm run docs:api-extract` exits 0 with no pending diffs in `etc/api-report.md`.
- [ ] `tests/contract/index/noExportStar.test.ts` (new, AST scan) — assert `src/index.ts` has zero `export *`.

### Definition of done

- [ ] PR titled `refactor(sdk): explicit public surface in src/index.ts (closes TS-P0-19)`.
- [ ] All gates green.

### Out of scope

Re-organizing the modular folders themselves (that's TS-P0-20).

---

## [TS-P0-20] Apply modular folder contract to monolithic barrels

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:refactor` · **Area:** `area:foundation` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Modular Folder Contract": "each module = a folder with `Name.ts` + `Name.types.ts` + `Name.constants.ts` + `Name.spec.ts` + `index.ts`"; monolithic 600+-line `index.ts` files are unreadable and untestable.

### What (current state)

- [`src/adapters/index.ts`](../../src/adapters/index.ts) — ~672 lines, multiple adapters in one file.
- [`src/policy/index.ts`](../../src/policy/index.ts) — multi-concern monolith.
- [`src/memory/index.ts`](../../src/memory/index.ts) — ~700 lines.
- [`src/protocols/index.ts`](../../src/protocols/index.ts) — multi-concern monolith.
- The contract is already applied to `src/domain/task/`, `src/domain/identifiers/`, `src/application/contracts/`, `src/configs/manifest/` — proves the pattern fits.

### How

For each monolithic barrel, split into per-concern subfolders, each following the contract:

1. `src/adapters/{LocalDevSandbox,LocalObjectArtifact,CursorCliCodeAgent,RegexPiiRedactor,JailbreakPatternScanner,TokenBucketRateLimiter}/{Name.ts,Name.types.ts,Name.constants.ts,Name.errors.ts,Name.zod.ts (when applicable),Name.spec.ts,index.ts}`.
2. `src/policy/{Authorize,RateLimit,TenantIsolation,Audit}/...`.
3. `src/memory/{LocalSqlite,InMemory,Redis (placeholder)}/...` (further split by tier in TS-CAP-P0-09).
4. `src/protocols/{JsonRpc,Mcp,A2a,OpenApi}/...` (full implementations land via TS-CAP-P0-17/18/19).
5. Each barrel `index.ts` re-exports only the public surface; internals carry `@internal`.

### Coding standards

One concept per file (the `Name.ts`); types in `Name.types.ts`; error classes in `Name.errors.ts`; tests colocated in `Name.spec.ts` (unit) + `tests/contract/...` (contract); `index.ts` is `export { … } from './Name.js'` — no logic.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `tests/contract/structure/modularFolderContract.test.ts` (new, FS scan) — assert every direct subfolder under `src/adapters/`, `src/policy/`, `src/memory/`, `src/protocols/` follows the file-shape contract.
- [ ] No file under `src/{adapters,policy,memory,protocols}/` exceeds 400 lines.

### Definition of done

- [ ] PR titled `refactor(structure): modular folder contract for adapters/policy/memory/protocols (closes TS-P0-20)`.
- [ ] All gates green.

### Out of scope

Splitting domain / application layers (already compliant); migration tooling for downstream consumers (consumers should import only from `src/index.ts`).

---

## Testing

## [TS-P0-21] Per-port shape contract tests + auto-derived port freeze list

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:tests` · **Area:** `area:tests` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Testing Standards" + §"Interface Design Rules": "every public port has a typed shape contract test that fails when the interface drifts."

### What (current state)

- `EXPECTED_PORT_TYPE_NAMES` in [`src/ports/__tests__/ports.shape.test.ts`](../../src/ports/__tests__/ports.shape.test.ts) is a hand-maintained allowlist — and it **omits `ContentSafetyDecision` and `ContentSafetyScannerPort`** (drift detected in audit).
- No per-port shape contract test files.

### How

1. Author `tests/contract/ports/<portName>.shape.test.ts` — one file per `src/ports/*.port.ts`. Use `expectTypeOf<Port>()` from Vitest.
2. Auto-derive the freeze list in `src/ports/__tests__/ports.shape.test.ts` from `import.meta.glob` over `src/ports/*.port.ts` — no hand-maintained allowlist.
3. Add a contract test that asserts every port file has a matching shape test in `tests/contract/ports/`.

### Coding standards

Shape tests use compile-time assertions only (no runtime calls); freeze-list derivation is deterministic; new port files automatically pick up the contract test obligation.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `npm run test:contract` exits 0 with one passing shape test per port.
- [ ] `tests/contract/ports/coverage.test.ts` (new) — assert no port file is missing a shape test.

### Definition of done

- [ ] PR titled `test(contract): per-port shape tests + auto-freeze (closes TS-P0-21)`.
- [ ] All gates green.

### Out of scope

Behavioral contract tests (those land per-port in their own implementation issues).

---

## [TS-P0-22] Migrate property tests to real `fast-check` runs

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:tests` · **Area:** `area:tests` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Testing Standards" §13.5: "every Zod schema and every canonical-JSON / hash / brand has property tests via `fast-check` covering at least four properties (round-trip, idempotence, monotonicity, equivalence)."

### What (current state)

- `tests/property/idempotencyKey.test.ts` and `tests/property/stableJsonSerialization.test.ts` exist (untracked) but do not actually use `fast-check` `it.prop(...)`.

### How

1. Add dev dep `npm i -DE fast-check@^3`.
2. Migrate `idempotencyKey.test.ts` to `it.prop([fc.record({ tenantId: ..., params: fc.anything() })])` exercising the real key derivation from TS-P0-18.
3. Migrate `stableJsonSerialization.test.ts` to property-test the canonical-JSON helper from `src/policy/index.ts` for round-trip + key-order invariance.
4. Add a property test per `*.zod.ts` schema covering the four-property checklist from §13.5.3.
5. Add property tests for every brand parser (TS-P0-01).

### Coding standards

Property tests live under `tests/property/`; runs are seeded for reproducibility; failure shrinks are reported with the structured logger.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `npm run test:property` exits 0 — at least 1000 runs per property.
- [ ] `tests/contract/property/coverage.test.ts` (new) — assert every `*.zod.ts` and every brand has at least one property test.

### Definition of done

- [ ] PR titled `test(property): migrate to real fast-check runs (closes TS-P0-22)`.
- [ ] All gates green.

### Out of scope

Replacing Vitest with a different runner; mutation testing (already wired via Stryker — separate issue if needed).

---

## [TS-P0-23] Add real e2e HTTP JSON-RPC + MCP tests

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:tests` · **Area:** `area:tests` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Testing Standards": "e2e tests drive the real HTTP surface; handler-only unit tests are not e2e."

### What (current state)

- E2E suite does not exercise real HTTP `tasks/create → tasks/get` or MCP `tools/list → tools/call`.
- Existing `tests/e2e/{chaos,fuzz}.test.ts` test handlers in isolation, not the wire surface.

### How

1. Author `tests/e2e/jsonRpc.e2e.test.ts` — spin up `createRuntimeApp` on an ephemeral port, POST `tasks/create` with a real envelope, then `tasks/get`, assert wire shape.
2. Author `tests/e2e/mcp.e2e.test.ts` — same but for MCP `tools/list` then `tools/call` (depends on TS-CAP-P0-17 for the full server, but stubs an MCP method until then).
3. Move handler-only tests from `tests/e2e/{chaos,fuzz}.test.ts` to `tests/contract/` if they don't drive the wire surface — keep `tests/e2e/` for true black-box tests.

### Coding standards

E2E spin-ups use the real DI graph (no mocked adapters); ephemeral ports via `:0`; teardown closes the server in `afterEach`.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `npm run test:e2e` exits 0 and includes the new files.
- [ ] `tests/contract/structure/e2eDrivesHttp.test.ts` (new) — assert no `tests/e2e/*.test.ts` calls handlers directly.

### Definition of done

- [ ] PR titled `test(e2e): real HTTP JSON-RPC + MCP suites (closes TS-P0-23)`.
- [ ] All gates green.

### Out of scope

Performance / load testing (separate issue); browser-based e2e.

---

## [TS-P0-24] Architecture-parity contract test (ESLint zones ↔ dependency-cruiser)

> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:tests` · **Area:** `area:tests` · **Epic:** `epic:typescript-clean-code` · **Milestone:** `v0.1.0-alpha.1`

### Why

Guideline §"Modules And Public APIs": "architectural boundaries are enforced by exactly one source of truth; if two tools claim to enforce them, they must agree."

### What (current state)

- [`eslint.config.mjs`](../../eslint.config.mjs) `import-x/no-restricted-paths` zones describe layer-edge prohibitions.
- [`.dependency-cruiser.cjs`](../../.dependency-cruiser.cjs) `forbidden` rules describe layer-edge prohibitions.
- The repo claims (in `.dependency-cruiser.cjs:6-8`) that `tests/contract/repoShape.test.ts` enforces parity — it does not.

### How

1. Author `tests/contract/architectureParity.test.ts`:
   ```ts
   const eslintZones = parseEslintRestrictedPaths(eslintConfig);
   const dcRules = parseDependencyCruiserForbidden(dcConfig);
   const eslintEdges = normalizeEdges(eslintZones);
   const dcEdges = normalizeEdges(dcRules);
   expect(eslintEdges).toEqual(dcEdges);
   ```
2. Update the comment in `.dependency-cruiser.cjs:6-8` to point at the new test.
3. The normalizer expresses each rule as a `{ from: string, to: string, allowed: boolean }` triple so the two configs can be compared structurally.

### Coding standards

The normalizer is exhaustive (`assertNever` over rule kinds per TS-P0-02); the test fails on any drift, not just on additions; debug output prints the diff in a copy-pasteable diff format.

### Strict mechanical acceptance

- [ ] `npm run typecheck`, `lint`, `boundaries` exit 0.
- [ ] `npm run test:contract -- architectureParity` passes.
- [ ] Inducing a drift (add a forbidden edge to one config but not the other) makes the test fail with a clear diff.

### Definition of done

- [ ] PR titled `test(contract): architecture-parity ESLint↔depcruiser (closes TS-P0-24)`.
- [ ] All gates green.

### Out of scope

Reconciling the two configs into a single source of truth (separate refactor — for now we just enforce parity).
