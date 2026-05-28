# Contributing to va-op-alpha-ts

Thank you for your interest in contributing! This project is a pure-TypeScript
agent runtime, and we hold a high quality bar to support its OpenSSF Best
Practices Gold and SLSA L3 posture.

## Code of Conduct

This project follows the [Contributor Covenant 2.1](CODE_OF_CONDUCT.md). By
participating, you agree to abide by it.

## Quick contribution loop

1. Fork the repo, create a feature branch from `main`.
2. `npm ci --ignore-scripts` (the `.npmrc` gate enforces this).
3. Make your change, with tests, behind a Conventional Commit:
   `feat(<scope>): <subject> (closes P<wave>-<num>)`
4. `npm run check && npm test` must be green.
5. `git commit -s` (DCO sign-off is **required** — see below).
6. Open a PR against `main`. CI re-runs the same chain plus security scans.

## Mandatory gates

| Gate                   | Command                  | When it runs           |
| ---------------------- | ------------------------ | ---------------------- |
| Format                 | `npm run format:check`   | local + CI             |
| ESLint strict profile  | `npm run lint`           | local + CI             |
| TypeScript typecheck   | `npm run typecheck`      | local + CI             |
| Hexagonal boundaries   | `npm run boundaries`     | local + CI             |
| Unit / contract / e2e  | `npm run test`           | local + CI             |
| TSDoc / JSDoc coverage | `npm run docs:tsdoc`     | local + CI             |
| `npm audit` (high)     | `npm run audit:security` | CI                     |
| OSV-scanner            | `_security-scans.yml`    | CI nightly + on PR     |
| SLSA L3 provenance     | `release-provenance.yml` | release publish only   |
| Conventional Commits   | `.husky/commit-msg`      | local + CI             |
| DCO sign-off           | `dcoapp/app` GitHub bot  | server-side at PR-time |

## Conventional Commits

Subject line: `type(scope): subject (closes P<wave>-<num>)` where `type` is
one of `feat | fix | perf | refactor | docs | test | build | ci | chore | revert | style`.
The full list of allowed scopes lives in [`scopes.mjs`](scopes.mjs).

## DCO sign-off

Every commit must carry a trailing `Signed-off-by: Name <email>` line. The
easiest path is `git commit -s`. The `dcoapp/app` GitHub bot enforces this
server-side at PR time.

## Test policy

- Six vitest projects: `unit`, `property`, `contract`, `integration`, `e2e`,
  `eval`. See [`vitest.config.ts`](vitest.config.ts).
- New code lands with unit tests; cross-cutting features land with contract
  tests; multi-process behaviour lands with integration tests.
- TDD where it makes sense; we prefer mechanical acceptance criteria.

## Reporting security issues

**Do not** open a public issue. Email security@agentic-it-ops.example with
the details and a CVSS-style severity estimate. See [`SECURITY.md`](SECURITY.md).

## License

By contributing, you agree that your contributions will be licensed under
the [Apache-2.0 License](LICENSE).
