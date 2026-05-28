<!--
PR template — every PR MUST follow this structure (BACKLOG P0-05).
Source-of-truth: implementation_andrules.md §15.4.5 (CHANGELOG gate) + §15.5
(pre-commit + branch protection).
-->

## Summary

<!-- 1-3 sentences: what changed and why. Link the BACKLOG ID below. -->

## Backlog item

Closes #<issue-number> &nbsp; · &nbsp; Backlog ID: `P{N}-{NN}`

<!--
Use `Closes #N` (auto-closes the issue on merge) or `Refs #N` (links without
closing). The backlog ID must match BACKLOG.md so the seed-github-issues.ts
cache stays consistent.
-->

## Type of change

<!-- Tick exactly one. Mirrors Conventional Commits (commitlint.config.mjs §15.4.2). -->

- [ ] `feat` — new user-visible feature
- [ ] `fix` — bug fix
- [ ] `perf` — performance improvement (no behaviour change)
- [ ] `refactor` — internal restructure (no behaviour change)
- [ ] `docs` — documentation only
- [ ] `test` — test-only change
- [ ] `build` — build system / dependencies
- [ ] `ci` — CI / CD pipeline change
- [ ] `chore` — repo housekeeping
- [ ] `style` — formatting only (no code logic change)
- [ ] `revert` — reverts a prior commit

## Scope (Conventional Commits)

<!-- One of the validScopes from scopes.mjs §15.4.2 -->

- [ ] agent · application · domain · ports · adapters · controllers · protocols · runtime
- [ ] memory · tools · observability · auth · config · schemas
- [ ] tests · ci · docs · deps · release · security

## Mechanical acceptance (from BACKLOG.md)

<!-- Paste the exact mechanical-acceptance line from this issue's BACKLOG row. -->

```
<paste the BACKLOG row's "Mechanical acceptance" cell>
```

How this PR satisfies it (commands run + their exit codes):

```bash
# e.g.
$ npm ci --ignore-scripts
$ npm run check
$ npm run test:unit
```

## Checklist

### Always required

- [ ] My commit messages follow Conventional Commits (`<type>(<scope>): <subject>`).
- [ ] Each commit is signed-off (`Signed-off-by: Name <email>`) — DCO.
- [ ] Each commit is GPG-signed (will be enforced by P0-07 ruleset).
- [ ] PR title matches the merge-commit shape: `<type>(<scope>): <subject> (#<PR>)`.
- [ ] `npm run check` passes locally (format + lint + typecheck + boundaries).
- [ ] `npm run test` passes locally (unit + contract; e2e best-effort).
- [ ] Any new exported symbol in `src/**` has a TSDoc block per §15.6.2 layer 9.

### When applicable

- [ ] **CHANGELOG entry added** under `## [Unreleased]` for any `feat:` or `fix:` (§15.4.5).
- [ ] **SECURITY.md updated** if this PR touches the threat model, key rotation, or disclosure flow.
- [ ] **CODEOWNERS** updated if this PR adds a new top-level layer in `src/`.
- [ ] **Renovate / Dependabot** allow-list updated if this PR adds a top-level dependency (§14.12).
- [ ] **Boundary review:** if this PR touches `.dependency-cruiser.cjs` OR `eslint.config.mjs`'s `import-x/no-restricted-paths`, the contract test in `tests/contract/repoShape.test.ts` (P3-26) was updated in lock-step.
- [ ] **Husky hash fixture** (`tests/fixtures/husky-hashes.json`) updated if this PR intentionally changes a `.husky/*` script.

## Risk assessment

<!-- Required for any change to: src/auth/, src/policy/, src/configs/, src/runtime/, src/adapters/aws/* -->

- Affected layer(s):
- Blast radius if rolled back:
- Rollback procedure:

## Screenshots / output

<!-- Required for: agent-card changes, OpenAPI changes, generated reports. -->

---

By opening this PR I certify that this contribution conforms to the
**Developer Certificate of Origin** (DCO) v1.1 — see https://developercertificate.org —
and that I have the right to submit it under the project's Apache-2.0 license.
