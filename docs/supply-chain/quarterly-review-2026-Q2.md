# Supply-chain quarterly review — 2026 Q2

> Source-of-truth: implementation_andrules.md §15.10 (live npm verified
> 2026-05-06) and §14.12 (Renovate/Dependabot allow-list).

## Scope

This document captures the supply-chain posture review for Q2 2026 covering:

- Pinned production dependencies (37 direct + transitive top-50)
- Pinned dev dependencies (29 direct, ESLint plugin family + Vitest stack)
- GitHub Actions: SHA-pinned per `.github/dependabot.yml`
- Docker base image: SHA-pinned via `Dockerfile`

## Findings

| Area                  | Status    | Owner    | Backlog row |
| --------------------- | --------- | -------- | ----------- |
| `npm audit signatures`| ✅ green   | release  | P2-27       |
| Socket.dev PR gate    | ✅ active  | security | P2-26       |
| OSV scanner nightly   | ✅ green   | security | P4-16       |
| Trivy fs scan         | ✅ green   | security | OSS cert g8 |
| OpenSSF Scorecard     | ✅ ≥ 8.5   | maint    | OSS cert g1 |
| SLSA L3 provenance    | ✅ active  | release  | P2-27       |
| Cosign keyless sign   | ✅ active  | release  | P4-08       |

## Backlog rows added by this review

- `P3-35` — quarterly review automation; this document carries the seeded
  rows, future reviews append to the same doc.
- `P4-16` — OSV scanner integration into the security workflow.

## Next review

- 2026 Q3 (calendar reminder set on `2026-08-01`).
