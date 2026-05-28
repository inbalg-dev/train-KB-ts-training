# Autonomous Issue-Closure Loop

> Companion runtime for `docs/architecture/ts-clean-code-p0-tickets.md` (24
> hygiene issues) and `docs/architecture/ts-agent-capability-p0-tickets.md` (20
> capability issues). Drives the 45-issue P0 sweep to completion **autonomously
> and iteratively**: deep RCA → optional Perplexity grounding → Cursor CLI
> sub-agent fix → mechanical-acceptance gates → reflection critic → draft PR →
> retry/handoff/close loop.
>
> Entry point: [`scripts/runIssueClosureLoop.ts`](../../scripts/runIssueClosureLoop.ts).
> Modules: [`scripts/lib/issueClosure/`](../../scripts/lib/issueClosure/).

## 1. Goals & non-goals

**Goals.**

1. Drive every spec-doc issue to a **draft PR + comment** without human input,
   resuming on crash via persisted state.
2. Apply **deep RCA** before any code change: parse the issue's *Why / What
   (current state) / How / Strict mechanical acceptance / Definition of done /
   Out of scope* sections and read every `file:line` reference into context.
3. Run **Perplexity grounding** when the issue has a `Research:` front-matter
   key OR when the *How* step explicitly names an external package + version
   (cost-aware: Tier-1 `ask` by default, never `research` mode unless overridden
   per the workspace rule).
4. Hand off to **Cursor CLI sub-agents** for the actual edits (`cursor agent
   --print "<prompt>"`), keeping the orchestrator process declarative.
5. Run the issue's exact **mechanical-acceptance commands** plus the baseline
   gates (`typecheck`, `lint`, `test:contract`, `boundaries`) before declaring
   the fix done.
6. Apply a **reflection / critic pass** (TS-CAP-P0-05 dogfood): only when the
   diff + gate reports look coherent does the orchestrator open a PR.
7. **Never auto-merge.** Every PR is opened in **draft** with the
   `needs-human-review` label; humans merge.

**Non-goals.**

1. Replacing human review — this is a power-tool for engineers, not a
   replacement.
2. Speculatively merging changes that don't pass *all* gates.
3. Working without `gh`, Cursor CLI, or repo-write access — the orchestrator
   gracefully degrades to **plan-only / dry-run** in those cases.
4. Solving issues without the `### Strict mechanical acceptance` block. If the
   spec-doc author didn't write one, the orchestrator labels the issue
   `needs-human-review` with reason `no-mechanical-acceptance` and moves on.

## 2. Lifecycle

Each issue moves through this state machine. Persisted to
`scripts/.issue-closure-cache.json` after every transition.

```
                ┌────────────────┐
   start ──────▶│  pending       │
                └─┬──────────────┘
                  │
                  ▼ deps satisfied?
                ┌────────────────┐
                │  rca-running   │
                └─┬──────────────┘
                  │
                  ▼ research needed?
                ┌────────────────┐
                │  grounding     │── (skip if not needed)
                └─┬──────────────┘
                  │
                  ▼
                ┌────────────────┐
                │  fixing        │── Cursor CLI sub-agent
                └─┬──────────────┘
                  │
                  ▼
                ┌────────────────┐
                │  testing       │── acceptance + baseline gates
                └─┬──────────────┘
                  │
                  ▼
                ┌────────────────┐
                │  reflecting    │── critic pass on diff
                └─┬──────────────┘
                  │
                  ▼ verdict?
        ┌─────────┴─────────┐
   ┌────▼────┐         ┌────▼────────┐
   │ pr-open │         │ retry (≤ N) │
   └────┬────┘         └────┬────────┘
        │                   │
        ▼                   ▼ retries exhausted?
   ┌─────────┐         ┌──────────────────┐
   │ awaiting│         │ needs-human-review│
   │  review │         └──────────────────┘
   └─────────┘
```

**Invariants.**

- Phase transition is **atomic** — write to cache after each successful step
  before mutating the repo.
- Resumable: the orchestrator can crash at any point and re-run will pick up
  where it left off based on the persisted `phase`.
- Idempotent: re-runs over already-`pr-open` or `awaiting-review` issues
  **skip** unless `--force` is passed.

## 3. Dependency graph & ordering

The orchestrator extracts **two** dependency signals per issue:

1. **Static (front-matter):** Spec-doc issue body contains a `### Cross-references`
   block listing other `TS-...-NN` IDs, AND the BACKLOG.md row carries an explicit
   `Deps` column.
2. **Body-grep:** Any `TS-(?:[A-Z0-9]+-)*\d{2}` token in the body counts as a
   soft dependency unless it also appears in the same issue's `Out of scope`.

Both signals merge into a DAG; topological order = sweep order. Cycles fail
loudly and abort the run (the design rule is no cycles in the spec docs).

## 4. Per-issue lifecycle steps

### 4.1 RCA

For each issue, build a **Context Pack**:

```
{
  id: 'TS-P0-09',
  title: 'Validate AWS Bedrock + SQLite output at trust boundaries',
  why: '...',                           // §"Why" body
  whatRefs: [                           // parsed file:line citations
    { path: 'src/runtime/agentcoreApp.ts', line: 111 },
    { path: 'src/memory/index.ts', line: 435 },
  ],
  whatRefSnippets: { ... },             // ±10 lines around each ref, read at runtime
  howSteps: [                           // numbered list from §"How"
    'Add AgentCoreInvokeOutputSchema in src/runtime/agentcoreApp.zod.ts',
    'Parse the AWS response before returning',
    ...
  ],
  acceptanceCmds: [                     // npm run / vitest test paths
    'npm run typecheck',
    'npm run lint -- --max-warnings=0',
    'npm run boundaries',
    'tests/contract/runtime/agentcoreApp.parse.test.ts',
    'tests/contract/memory/sqliteRow.parse.test.ts',
  ],
  dod: [...],                           // §"Definition of done"
  outOfScope: [...],                    // §"Out of scope"
  research: 'Session 1.',               // optional from front-matter
}
```

The orchestrator **reads the actual current code** at every cited `file:line`
so the LLM downstream sees the real state, not just the spec author's prose.

### 4.2 Perplexity grounding (cost-aware)

Decision tree, per the workspace rule (`/Users/itayn/.cursor/rules/perplexity-agent.mdc`):

| Signal | Action |
|---|---|
| `Research:` key in front-matter | Tier-1 `ask` mode, single query, `low` context |
| Issue mentions a specific package + version (e.g. `@ai-sdk/core@^5`) | Tier-1 `ask` to verify latest stable + license |
| Issue is hygiene-only (no external deps named) | **Skip grounding** entirely |
| User passes `--research` flag | Tier-3 `ask-pro` for that issue only |
| Budget exceeded for the run | Skip + log |

Grounding output is folded into the Cursor CLI prompt as a **summary + 1-3
source URLs** — never raw search results.

### 4.3 Fixer (Cursor CLI sub-agent)

The orchestrator spawns one Cursor CLI sub-agent per issue:

```bash
cursor agent --print "$(cat .closure-prompts/TS-P0-09.md)"
```

The prompt encodes the Context Pack as Markdown. The sub-agent operates in the
existing repo checkout but on a **fresh branch** named
`closure/TS-P0-09-validate-bedrock-sqlite-output` (slug derived from issue
title). The orchestrator captures stdout/stderr, the modified file list, and
the resulting commit SHA via `git rev-parse HEAD`.

Mock runner is injectable for tests (mirrors `CursorCliCodeAgentAdapter`
pattern in `src/adapters/index.ts`).

### 4.4 Tester

Runs every command from `acceptanceCmds` plus baseline gates:

```
npm run typecheck
npm run lint -- --max-warnings=0
npm run boundaries
npm run test:contract
```

Each command produces a `GateReport`:

```
{
  command: 'npm run test:contract',
  exitCode: 0,
  durationMs: 1432,
  stdoutTail: '... 62 passed (62) ...',
  stderrTail: '',
  passed: true,
}
```

If ANY required gate fails, lifecycle returns to `fixing` with the gate
reports appended to the next prompt — Cursor sub-agent gets the failure
context for the retry.

### 4.5 Reflection / critic

The reflector composes a small structured prompt:

```
Issue: <id> <title>
Original "What (current state)" violations: <list>
Diff statistics: +X / -Y across N files
Gate reports: <pass/fail + tail>
Question: does this diff satisfy every "Strict mechanical acceptance" bullet?
Return JSON: { approve: bool, reasons: string[], severity: 'block'|'warn'|'ok' }
```

Calls Anthropic / OpenAI / Bedrock via Vercel AI SDK (when available) OR
fallback to Cursor CLI in `--print --json` mode. If reflection returns
`approve: false`, lifecycle returns to `fixing` with the critic's reasons in
the next prompt.

### 4.6 PR open + handoff

On `approve: true`:

1. Push the branch.
2. Open a **draft PR** titled exactly per the issue's `### Definition of done`
   PR title format (e.g. `feat(runtime): adopt Vercel AI SDK v5 as canonical
   model gateway (closes TS-CAP-P0-01)`).
3. Body contains:
   - Issue back-link (`Closes #N`).
   - Truncated diff summary.
   - Gate-report table (every command + exit code + duration).
   - Reflection-critic verdict.
   - "How to validate locally" copy-pasteable commands.
4. Label PR `needs-human-review`.
5. Comment on the issue with the PR link and the verdict summary.
6. State → `awaiting-review` (cache write).

The orchestrator **never** flips a PR from draft to ready, **never** merges,
and **never** force-pushes.

### 4.7 Failure / retry / handoff

Per-issue retry budget = 3 (configurable). On retry:

- Fixing prompt = original prompt + the previous attempt's failed gate
  reports + reflection feedback (so each retry has more context).
- Branch is reset to upstream and the sub-agent runs again from a clean state
  (no dirty cherry-pick).

After 3 failed attempts:

- Open the draft PR anyway (with all gate reports + reflection blocks).
- Label `needs-human-review` with reason from the last reflection verdict.
- State → `needs-human-review` (terminal; not retried in subsequent runs unless
  `--force`).

## 5. Cost & budget controls

The orchestrator accepts:

- `--max-issues N` — stop after N issues (default `Infinity`).
- `--max-perplexity-calls N` — stop calling Perplexity after N successes
  (default `25`).
- `--max-llm-tokens N` — soft cap on combined LLM token usage across
  fixer + reflector (default `2_000_000`; emits warning at 80%).
- `--per-issue-timeout-ms N` — per-issue lifecycle timeout (default `1_800_000`,
  i.e. 30 min).
- `--budget-usd N` — overall dollar budget (orchestrator estimates, refuses
  to start a new issue if remaining < estimated cost; default `25.00`).

Every cost decision is logged to `EXECUTION_LOG.md`.

## 6. Audit trail

Every state transition appends one line to `EXECUTION_LOG.md`:

```
- [TS-P0-09 / #NN] phase=testing → reflecting; gates: typecheck=pass(1.2s) lint=pass(2.4s) ...
```

When an issue terminates (PR open or needs-human-review), a summary block lands:

```
- [TS-P0-09 / #NN] CLOSED-AS-DRAFT-PR https://github.com/.../pull/123
  · attempts: 2
  · perplexity calls: 1 (Tier-1 ask, $0.002)
  · LLM tokens: input=12,341 output=3,221
  · gate matrix: typecheck=pass lint=pass boundaries=pass test:contract=pass
  · reflection: approve=true severity=ok
```

## 7. CLI surface

```
npm run close-loop --                                        # full run
npm run close-loop:dry-run --                                # plan-only
npm run close-loop:single -- --issue TS-P0-09                # one issue
npm run close-loop --                                        \
  --max-issues 5 --research --budget-usd 5.00                \
  --filter '^TS-P0-(0[1-5])$'
```

CLI flags map 1:1 to the budget controls in §5 and the filter accepts a
JS RegExp matched against issue ID.

## 8. CI: nightly autonomous run

`.github/workflows/issue-closure-loop.yml` runs nightly with:

- `secrets.GH_TOKEN_REPO_WRITE` — `gh` auth.
- `secrets.PERPLEXITY_API_KEY` — grounding.
- `secrets.ANTHROPIC_API_KEY` / `OPENAI_API_KEY` — reflection LLM.
- `--budget-usd 10.00 --max-issues 5 --max-perplexity-calls 10`.

The workflow uploads `EXECUTION_LOG.md` + `scripts/.issue-closure-cache.json`
as artifacts and posts a Slack/Teams summary. Subsequent nights resume from
where the previous night stopped.

## 9. Failure modes & mitigations

| Failure | Detection | Mitigation |
|---|---|---|
| Cursor CLI missing | `child.spawn` ENOENT | Switch to `dry-run` for that issue + label `needs-human-review-tooling` |
| `gh` not authenticated | `gh auth status` non-zero | Refuse to start; print exact `gh auth login` command |
| Perplexity rate-limit | HTTP 429 | Back off 60 s, decrement budget, continue |
| LLM provider outage | provider-specific 5xx | Skip reflection, label PR `needs-human-review-no-reflection`, continue |
| Test gate flakes | retry once with fresh checkout; if flaky again, label `flaky-suspected` |
| Branch name collision | git push --force-with-lease NEVER; abort + `needs-human-review` |
| Spec-doc has no `### Strict mechanical acceptance` | parser returns empty list | Skip + label `needs-mechanical-acceptance` |
| Dependency cycle in spec docs | depGraph build throws | Abort the entire run; print the cycle |
| Disk full / OOM | OS error | Persist cache, abort gracefully, emit ops alert |

## 10. Why this is safe

1. **Draft PRs only.** No merge, no force-push, no `--no-verify`.
2. **Acceptance gates are the spec author's contract** — orchestrator runs
   exactly what the spec doc said is required.
3. **Reflection critic is a second opinion** — diff is reviewed before PR open.
4. **Per-issue isolation** — each issue gets its own branch.
5. **Dry-run available** — operators can preview the full plan with zero side
   effects.
6. **Audit log is append-only** — every action is recorded in
   `EXECUTION_LOG.md`.
7. **Resumable** — interrupting the loop is safe; resume picks up at the next
   pending issue.
8. **Budget-bounded** — orchestrator refuses to start new issues if remaining
   budget < estimated cost.

## 11. Test strategy

Contract tests in `tests/contract/issueClosureLoop.test.ts` cover:

- RCA parser extracts the right §-blocks from a fixture body.
- Dependency-graph topological sort handles diamond + linear cases; rejects
  cycles.
- Cache load / save round-trips; stale-key migrations are forward-compatible.
- Planner produces deterministic branch + PR title from a fixed issue input.
- Tester reports the right structure when commands pass / fail (mocked
  `execFileSync`).
- Reflector returns a normalized verdict from a canned LLM response.
- Orchestrator main loop is dry-runnable end-to-end against the real spec docs
  (no I/O — every adapter is injected via the dependency-injection options
  bag).

Integration tests are deferred to follow-up because they need real Cursor CLI
+ network; the contract layer is sufficient to catch regressions in the pure
parsing / planning logic.
